/**
 * Static artwork, painted once into offscreen canvases at device resolution.
 * Everything is drawn from the same geometry the simulation uses.
 */
import {
  BAY, CARR, DISC, DRIVE, FDRAIN, FLOOR, GUARD, H, HOUSE, MAT, MOTOR, OUTLET, POCKETS, PULLEY, RAILS, RAIL_Y0, RAIL_Y1,
  RIM, ROD, ROD_ANGLE, ROD_LEN, ROD_N, ROD_U, SLOT, W, WALL, HOSE_END,
} from './geom';
import { TAU, rng } from './util';

type Ctx = CanvasRenderingContext2D;
export const GREEN = '#8FE000';
export const UPPER = { x: 40, y: 180, w: 710, h: 660 };
export const LID = { x: 30, y: 120, w: 720, h: 790 };
export const KNOBS = [150, 250, 520, 630];

export interface Art {
  scale: number;
  base: HTMLCanvasElement;
  upper: HTMLCanvasElement;
  wet: HTMLCanvasElement;
  disc: HTMLCanvasElement;
  lid: HTMLCanvasElement;
  lidInner: HTMLCanvasElement;
  hose: { x: number; y: number; nx: number; ny: number }[];
  /** the shop floor beyond the scene: a tile of bare concrete and a strip of floor tape, both seamless */
  apron: HTMLCanvasElement;
  tape: HTMLCanvasElement;
}

/** Seamless concrete, so the floor runs on past the scene to every edge of the screen. */
export const APRON = 256, TAPE = { w: 26, h: 340 };
function paintApron(s: number, R: () => number) {
  const [c, g] = mk(APRON, APRON, s);
  g.fillStyle = '#9a9b97';
  g.fillRect(0, 0, APRON, APRON);
  // every mark is drawn at its wrapped copies too, so the tile has no seams
  const wrap = (x: number, y: number, r: number, draw: (x: number, y: number) => void) => {
    for (const dx of [-APRON, 0, APRON]) for (const dy of [-APRON, 0, APRON])
      if (x + dx > -r && x + dx < APRON + r && y + dy > -r && y + dy < APRON + r) draw(x + dx, y + dy);
  };
  for (let i = 0; i < 6; i++) {
    const x = R() * APRON, y = R() * APRON, r = 60 + R() * 120, col = R() < 0.5 ? 'rgba(60,62,60,0.06)' : 'rgba(225,226,220,0.07)';
    wrap(x, y, r, (px, py) => { g.fillStyle = rad(g, px, py, 0, r, [[0, col], [1, 'rgba(128,128,128,0)']]); g.fillRect(px - r, py - r, r * 2, r * 2); });
  }
  for (let i = 0; i < (15000 * APRON * APRON) / (W * H); i++) {
    const x = R() * APRON, y = R() * APRON, k = R();
    let fill: string, r: number;
    if (k < 0.5) { fill = `rgba(70,72,70,${0.2 + R() * 0.35})`; r = 0.4 + R() * 1.1; }
    else if (k < 0.93) { fill = `rgba(215,216,210,${0.25 + R() * 0.4})`; r = 0.35 + R() * 1.0; }
    else if (k < 0.985) { fill = `rgba(118,108,96,${0.35 + R() * 0.3})`; r = 1 + R() * 1.8; }
    else { fill = `rgba(50,52,52,${0.3 + R() * 0.3})`; r = 1.2 + R() * 2.2; }
    wrap(x, y, r, (px, py) => { g.fillStyle = fill; circ(g, px, py, r); g.fill(); });
  }
  grain(g, s, 0.1);
  return c;
}
function paintTapeTile(s: number, R: () => number) {
  const [c, g] = mk(TAPE.w, TAPE.h, s);
  paintTape(g, R, 0, 0, TAPE.w, TAPE.h);
  return c;
}

function mk(w: number, h: number, s: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = Math.round(w * s);
  c.height = Math.round(h * s);
  const g = c.getContext('2d')!;
  g.scale(s, s);
  return [c, g];
}

const rr = (g: Ctx, x0: number, y0: number, x1: number, y1: number, r: number) => {
  g.beginPath();
  g.roundRect(x0, y0, x1 - x0, y1 - y0, r);
};
const circ = (g: Ctx, x: number, y: number, r: number) => {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
};
const lin = (g: Ctx, x0: number, y0: number, x1: number, y1: number, stops: [number, string][]) => {
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
};
const rad = (g: Ctx, x: number, y: number, r0: number, r1: number, stops: [number, string][]) => {
  const gr = g.createRadialGradient(x, y, r0, x, y, r1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
};
const STEEL: [number, string][] = [[0, '#dfe3e6'], [0.3, '#b4babf'], [0.62, '#c9ced2'], [1, '#8f969c']];
const ROD_STOPS: [number, string][] = [[0, '#3d4247'], [0.18, '#9aa1a7'], [0.36, '#f4f6f7'], [0.55, '#aab1b7'], [0.82, '#5c6268'], [1, '#2a2e33']];

let grainTile: HTMLCanvasElement | null = null;
function grain(g: Ctx, s: number, alpha: number) {
  if (!grainTile) {
    grainTile = document.createElement('canvas');
    grainTile.width = grainTile.height = 256;
    const t = grainTile.getContext('2d')!, im = t.createImageData(256, 256), R = rng(99);
    for (let i = 0; i < im.data.length; i += 4) {
      const v = R() < 0.5 ? 0 : 255;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
      im.data[i + 3] = R() * 110;
    }
    t.putImageData(im, 0, 0);
  }
  const p = g.createPattern(grainTile, 'repeat')!;
  p.setTransform(new DOMMatrix().scale(1 / s));
  g.save();
  g.globalAlpha = alpha;
  g.fillStyle = p;
  g.fillRect(-50, -50, W + 100, H + 100);
  g.restore();
}

/** Soft drop shadow of whatever `path` traces. */
function shadow(g: Ctx, s: number, path: () => void, blur: number, ox: number, oy: number, a: number) {
  g.save();
  g.shadowColor = `rgba(0,0,0,${a})`;
  g.shadowBlur = blur * s;
  g.shadowOffsetX = (ox + 3000) * s;
  g.shadowOffsetY = oy * s;
  g.translate(-3000, 0);
  g.fillStyle = '#000';
  path();
  g.fill();
  g.restore();
}

/** Light top-left / dark bottom-right edge inside the current path. */
function bevel(g: Ctx, path: () => void, w: number, light = 0.6, dark = 0.4) {
  g.save();
  path();
  g.clip();
  g.lineWidth = w * 2;
  g.strokeStyle = `rgba(0,0,0,${dark})`;
  g.translate(-w * 0.5, -w * 0.5);
  path();
  g.stroke();
  g.translate(w, w);
  g.strokeStyle = `rgba(255,255,255,${light})`;
  path();
  g.stroke();
  g.restore();
}

function brushed(g: Ctx, R: () => number, x0: number, y0: number, x1: number, y1: number, vertical: boolean, n: number, a = 0.16) {
  g.save();
  g.lineWidth = 0.5;
  for (let i = 0; i < n; i++) {
    g.strokeStyle = R() < 0.5 ? `rgba(255,255,255,${a * R()})` : `rgba(20,30,40,${a * R()})`;
    g.beginPath();
    if (vertical) {
      const x = x0 + R() * (x1 - x0), y = y0 + R() * (y1 - y0), l = 20 + R() * 120;
      g.moveTo(x, y);
      g.lineTo(x, Math.min(y1, y + l));
    } else {
      const x = x0 + R() * (x1 - x0), y = y0 + R() * (y1 - y0), l = 20 + R() * 120;
      g.moveTo(x, y);
      g.lineTo(Math.min(x1, x + l), y);
    }
    g.stroke();
  }
  g.restore();
}

function screw(g: Ctx, x: number, y: number, r: number, hex = true, rot = 0) {
  g.save();
  g.translate(x, y);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  circ(g, 0.8, 1.2, r + 0.8);
  g.fill();
  g.fillStyle = rad(g, -r * 0.3, -r * 0.3, 0, r * 1.2, [[0, '#f1f3f4'], [0.6, '#a9afb4'], [1, '#6c7378']]);
  circ(g, 0, 0, r);
  g.fill();
  g.rotate(rot);
  g.fillStyle = '#23272b';
  if (hex) {
    g.beginPath();
    for (let i = 0; i < 6; i++) g.lineTo(Math.cos((i * TAU) / 6) * r * 0.5, Math.sin((i * TAU) / 6) * r * 0.5);
    g.fill();
  } else {
    g.fillRect(-r * 0.75, -r * 0.14, r * 1.5, r * 0.28);
  }
  g.restore();
}

/** Irregular blotch, used for paint chips and stains. */
function blotch(g: Ctx, R: () => number, x: number, y: number, r: number, stretch = 1, rot = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.scale(stretch, 1);
  g.beginPath();
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU, rr2 = r * (0.55 + R() * 0.6);
    const px = Math.cos(a) * rr2, py = Math.sin(a) * rr2;
    i ? g.lineTo(px, py) : g.moveTo(px, py);
  }
  g.closePath();
  g.fill();
  g.restore();
}

// ------------------------------------------------------------------ shared paths
const pHouse = (g: Ctx) => rr(g, HOUSE.x0, HOUSE.y0, HOUSE.x1, HOUSE.y1, HOUSE.r);
const pInner = (g: Ctx) => rr(g, HOUSE.x0 + RIM, HOUSE.y0 + RIM, HOUSE.x1 - RIM, HOUSE.y1 - RIM, HOUSE.r - 8);
const pFloor = (g: Ctx) => rr(g, FLOOR.x0, FLOOR.y0, FLOOR.x1, FLOOR.y1, FLOOR.r);
const pMotor = (g: Ctx) => rr(g, MOTOR.x0, MOTOR.y0, MOTOR.x1, MOTOR.y1, MOTOR.r);
const pCarr = (g: Ctx) => rr(g, CARR.x0, CARR.y0, CARR.x1, CARR.y1, 6);
const pSlot = (g: Ctx) => rr(g, SLOT.x0, SLOT.y0, SLOT.x1, SLOT.y1, 9);
const pMat = (g: Ctx) => rr(g, MAT.x0, MAT.y0, MAT.x1, MAT.y1, MAT.r);
function pGuard(g: Ctx) {
  g.beginPath();
  g.arc(DISC.x, DISC.y, GUARD.r1, GUARD.a0, GUARD.a1);
  g.arc(DISC.x, DISC.y, GUARD.r0, GUARD.a1, GUARD.a0, true);
  g.closePath();
}
function pRods(g: Ctx) {
  g.beginPath();
  for (const s of [-1, 1]) {
    const ox = ROD_N.x * ROD.off * s, oy = ROD_N.y * ROD.off * s;
    const hx = ROD_N.x * ROD.r, hy = ROD_N.y * ROD.r;
    g.moveTo(ROD.ax + ox - hx, ROD.ay + oy - hy);
    g.lineTo(ROD.bx + ox - hx, ROD.by + oy - hy);
    g.lineTo(ROD.bx + ox + hx, ROD.by + oy + hy);
    g.lineTo(ROD.ax + ox + hx, ROD.ay + oy + hy);
    g.closePath();
  }
}
const bracketAt = (g: Ctx, end: number, f: () => void) => {
  g.save();
  g.translate(end ? ROD.bx : ROD.ax, end ? ROD.by : ROD.ay);
  g.rotate(ROD_ANGLE);
  f();
  g.restore();
};

export function hosePath() {
  const seg = [
    [392, 856, 392, 960, 566, 972, 486, 1034],
    [486, 1034, 420, 1086, 250, 1112, HOSE_END.x + 2, HOSE_END.y + 6],
  ];
  const pts: { x: number; y: number; nx: number; ny: number }[] = [];
  for (const [x0, y0, x1, y1, x2, y2, x3, y3] of seg)
    for (let i = 0; i <= 40; i++) {
      if (i === 0 && pts.length) continue;
      const t = i / 40, u = 1 - t;
      const x = u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3;
      const y = u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
      const dx = 3 * u * u * (x1 - x0) + 6 * u * t * (x2 - x1) + 3 * t * t * (x3 - x2);
      const dy = 3 * u * u * (y1 - y0) + 6 * u * t * (y2 - y1) + 3 * t * t * (y3 - y2);
      const l = Math.hypot(dx, dy) || 1;
      pts.push({ x, y, nx: -dy / l, ny: dx / l });
    }
  return pts;
}
const strokePts = (g: Ctx, pts: { x: number; y: number; nx: number; ny: number }[], off = 0, a = 0, b = pts.length - 1) => {
  g.beginPath();
  for (let i = a; i <= b; i++) {
    const p = pts[i];
    i === a ? g.moveTo(p.x + p.nx * off, p.y + p.ny * off) : g.lineTo(p.x + p.nx * off, p.y + p.ny * off);
  }
  g.stroke();
};

// ------------------------------------------------------------------------ floor
function paintFloor(g: Ctx, s: number, R: () => number) {
  g.fillStyle = '#9a9b97';
  g.fillRect(-40, -40, W + 80, H + 80);
  for (let i = 0; i < 70; i++) {
    const x = R() * W, y = R() * H, r = 60 + R() * 200;
    g.fillStyle = rad(g, x, y, 0, r, [[0, R() < 0.5 ? 'rgba(60,62,60,0.07)' : 'rgba(225,226,220,0.08)'], [1, 'rgba(128,128,128,0)']]);
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 15000; i++) {
    const x = R() * W, y = R() * H, k = R();
    if (k < 0.5) { g.fillStyle = `rgba(70,72,70,${0.2 + R() * 0.35})`; circ(g, x, y, 0.4 + R() * 1.1); }
    else if (k < 0.93) { g.fillStyle = `rgba(215,216,210,${0.25 + R() * 0.4})`; circ(g, x, y, 0.35 + R() * 1.0); }
    else if (k < 0.985) { g.fillStyle = `rgba(118,108,96,${0.35 + R() * 0.3})`; circ(g, x, y, 1 + R() * 1.8); }
    else { g.fillStyle = `rgba(50,52,52,${0.3 + R() * 0.3})`; circ(g, x, y, 1.2 + R() * 2.2); }
    g.fill();
  }
  // hairline crack
  g.strokeStyle = 'rgba(40,42,42,0.45)';
  g.lineWidth = 0.9;
  g.beginPath();
  let cx = 760, cy = -5;
  g.moveTo(cx, cy);
  while (cy < 520) { cx += (R() - 0.42) * 16; cy += 8 + R() * 18; g.lineTo(cx, cy); }
  g.stroke();
  g.strokeStyle = 'rgba(235,235,230,0.25)';
  g.lineWidth = 0.5;
  g.stroke();
  // old water stain running to the floor drain
  g.fillStyle = rad(g, FDRAIN.x + 20, FDRAIN.y - 10, 20, 170, [[0, 'rgba(58,56,50,0.30)'], [0.6, 'rgba(70,68,60,0.10)'], [1, 'rgba(70,68,60,0)']]);
  g.fillRect(-40, 860, 320, 360);
  grain(g, s, 0.1);
}

function paintTape(g: Ctx, R: () => number, x0: number, y0: number, w: number, len: number) {
  g.save();
  g.translate(x0, y0);
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.fillRect(0.5, 1, w + 1, len);
  g.beginPath();
  g.rect(0, 0, w, len);
  g.clip();
  g.fillStyle = '#e8b600';
  g.fillRect(0, 0, w, len);
  g.fillStyle = '#17181a';
  for (let y = -w; y < len + w; y += 34) {
    g.beginPath();
    g.moveTo(0, y + w); g.lineTo(w, y); g.lineTo(w, y + 17); g.lineTo(0, y + w + 17);
    g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,0.10)';
  g.fillRect(0, 0, 1.2, len);
  // wear: scuffed through to the concrete
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < len / 5; i++) {
    g.fillStyle = `rgba(0,0,0,${0.25 + R() * 0.6})`;
    blotch(g, R, R() * w, R() * len, 0.8 + R() * 3.4, 1 + R() * 2, R() * 3);
  }
  for (let i = 0; i < 5; i++) {
    g.fillStyle = 'rgba(0,0,0,0.9)';
    blotch(g, R, R() < 0.5 ? R() * 4 : w - R() * 4, R() * len, 4 + R() * 9, 0.7, R() * 3);
  }
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = 'rgba(80,76,66,0.16)';
  g.fillRect(0, 0, w, len);
  g.restore();
}

function paintFloorDrain(g: Ctx, s: number, R: () => number) {
  const { x, y, s: hs } = FDRAIN;
  shadow(g, s, () => rr(g, x - hs, y - hs, x + hs, y + hs, 5), 6, 0, 1, 0.5);
  g.fillStyle = lin(g, x - hs, y - hs, x + hs, y + hs, [[0, '#d9dcde'], [0.45, '#a4aaae'], [0.7, '#c4c8cb'], [1, '#868c91']]);
  rr(g, x - hs, y - hs, x + hs, y + hs, 5);
  g.fill();
  g.save();
  rr(g, x - hs, y - hs, x + hs, y + hs, 5);
  g.clip();
  // circular brushing
  g.lineWidth = 0.5;
  for (let i = 0; i < 260; i++) {
    const r = 4 + R() * 66, a = R() * TAU;
    g.strokeStyle = R() < 0.5 ? `rgba(255,255,255,${R() * 0.22})` : `rgba(30,36,42,${R() * 0.2})`;
    g.beginPath();
    g.arc(x, y, r, a, a + 0.3 + R() * 1.4);
    g.stroke();
  }
  g.restore();
  bevel(g, () => rr(g, x - hs, y - hs, x + hs, y + hs, 5), 1.6, 0.7, 0.45);
  // concentric slots
  for (let k = 0; k < 4; k++) {
    const r = 11 + k * 8.2;
    for (let q = 0; q < 4; q++) {
      const a0 = (q * TAU) / 4 + 0.16 + (k % 2 ? TAU / 8 : 0), a1 = a0 + TAU / 4 - 0.32;
      g.lineCap = 'round';
      g.strokeStyle = 'rgba(255,255,255,0.55)';
      g.lineWidth = 4.2;
      g.beginPath(); g.arc(x + 0.5, y + 0.7, r, a0, a1); g.stroke();
      g.strokeStyle = '#0b0c0d';
      g.lineWidth = 3.6;
      g.beginPath(); g.arc(x, y, r, a0, a1); g.stroke();
    }
  }
  g.lineCap = 'butt';
  g.fillStyle = '#0b0c0d';
  circ(g, x, y, 4.2);
  g.fill();
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) screw(g, x + sx * (hs - 8), y + sy * (hs - 8), 3.2, false, R() * 3);
}

function paintMat(g: Ctx, s: number, R: () => number) {
  shadow(g, s, () => pMat(g), 9, 2, 4, 0.5);
  g.fillStyle = lin(g, 0, MAT.y0, 0, MAT.y1, [[0, '#1d1e20'], [1, '#161718']]);
  pMat(g);
  g.fill();
  g.save();
  pMat(g);
  g.clip();
  grain(g, s, 0.1);
  // dusty wear where the operator stands
  for (let i = 0; i < 9; i++) {
    const x = 330 + R() * 300, y = 930 + R() * 170, r = 50 + R() * 80;
    g.fillStyle = rad(g, x, y, 0, r, [[0, 'rgba(150,150,140,0.07)'], [1, 'rgba(150,150,140,0)']]);
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  const pitch = 27, rowH = 23.4, hr = 7.6;
  for (let row = 0, y = MAT.y0 + 22; y < MAT.y1 - 14; y += rowH, row++)
    for (let x = MAT.x0 + 22 + (row % 2 ? pitch / 2 : 0); x < MAT.x1 - 14; x += pitch) {
      g.fillStyle = 'rgba(255,255,255,0.10)';
      circ(g, x + 0.7, y + 0.9, hr + 0.5);
      g.fill();
      g.fillStyle = '#6d6e6b';
      circ(g, x, y, hr);
      g.fill();
      g.fillStyle = rad(g, x - 2.4, y - 3, 2, hr + 3, [[0, 'rgba(0,0,0,0)'], [0.55, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0)']]);
      g.save();
      circ(g, x, y, hr);
      g.clip();
      g.fillStyle = 'rgba(0,0,0,0.62)';
      circ(g, x - 2.6, y - 3.2, hr);
      g.globalCompositeOperation = 'source-over';
      g.beginPath();
      g.arc(x, y, hr + 1, 0, TAU);
      g.arc(x + 2.6, y + 3.4, hr, 0, TAU, true);
      g.fill('evenodd');
      if (R() < 0.5) { g.fillStyle = `rgba(215,215,208,${0.3 + R() * 0.4})`; circ(g, x + (R() - 0.3) * 6, y + (R() - 0.3) * 6, 0.7); g.fill(); }
      g.restore();
    }
  g.restore();
  // raised border
  g.lineWidth = 1.2;
  g.strokeStyle = 'rgba(255,255,255,0.11)';
  rr(g, MAT.x0 + 7, MAT.y0 + 7, MAT.x1 - 7, MAT.y1 - 7, 6);
  g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.5)';
  rr(g, MAT.x0 + 8.2, MAT.y0 + 8.2, MAT.x1 - 5.8, MAT.y1 - 5.8, 6);
  g.stroke();
  bevel(g, () => pMat(g), 1.2, 0.16, 0.5);
}

function paintHose(g: Ctx, s: number, pts: Art['hose']) {
  g.save();
  g.lineCap = 'butt';
  g.lineJoin = 'round';
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.5)';
  g.shadowBlur = 7 * s;
  g.shadowOffsetX = 3 * s;
  g.shadowOffsetY = 5 * s;
  g.strokeStyle = 'rgba(150,175,140,0.5)';
  g.lineWidth = 19;
  strokePts(g, pts);
  g.restore();
  // tube wall, then the clear bore tinted green
  g.strokeStyle = 'rgba(150,186,132,0.62)';
  g.lineWidth = 20;
  strokePts(g, pts);
  g.strokeStyle = 'rgba(206,232,190,0.20)';
  g.lineWidth = 14.5;
  strokePts(g, pts);
  // braided reinforcement inside the wall
  g.strokeStyle = 'rgba(236,246,230,0.30)';
  g.lineWidth = 0.8;
  g.beginPath();
  for (let i = 0, last = -1, acc = 0; i < pts.length - 1; i++) {
    if (i > 0) acc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (acc < 5.5) continue;
    acc = 0;
    if (last >= 0) {
      const a = pts[last], b = pts[i];
      g.moveTo(a.x + a.nx * 7, a.y + a.ny * 7); g.lineTo(b.x - b.nx * 7, b.y - b.ny * 7);
      g.moveTo(a.x - a.nx * 7, a.y - a.ny * 7); g.lineTo(b.x + b.nx * 7, b.y + b.ny * 7);
    }
    last = i;
  }
  g.stroke();
  g.strokeStyle = 'rgba(40,60,30,0.5)';
  g.lineWidth = 1;
  strokePts(g, pts, 10);
  strokePts(g, pts, -10);
  g.restore();
}

/** Highlights that sit over whatever is running through the hose. */
export function paintHoseGloss(g: Ctx, pts: Art['hose']) {
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(235,255,225,0.5)';
  g.lineWidth = 1.7;
  strokePts(g, pts, 4.6, 2, pts.length - 3);
  g.strokeStyle = 'rgba(235,255,225,0.16)';
  g.lineWidth = 3.5;
  strokePts(g, pts, 3.2);
  g.strokeStyle = 'rgba(20,30,15,0.35)';
  g.lineWidth = 2;
  strokePts(g, pts, -6.4);
  // worm clamp at the machine, cut end over the drain
  const e = pts[pts.length - 1];
  g.strokeStyle = 'rgba(210,235,200,0.75)';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(e.x + e.nx * 9.5, e.y + e.ny * 9.5);
  g.lineTo(e.x - e.nx * 9.5, e.y - e.ny * 9.5);
  g.stroke();
  g.restore();
}

// ---------------------------------------------------------------------- housing
function paintKnobs(g: Ctx, s: number) {
  KNOBS.forEach((x, i) => {
    // every other one sits on a fat aluminium drum, like the feed adjusters on the real machine
    const big = i % 2 === 1, cw = big ? 23 : 14, kw = big ? 20 : 17, ky = big ? 880 : 874;
    shadow(g, s, () => rr(g, x - kw, 866, x + kw, 908, 5), 5, 2, 5, 0.55);
    g.fillStyle = lin(g, x - cw, 0, x + cw, 0, [[0, '#565c61'], [0.22, '#f2f4f5'], [0.45, '#b9bfc4'], [0.8, '#757c82'], [1, '#3b4045']]);
    rr(g, x - cw, 857, x + cw, ky + 2, 2);
    g.fill();
    // turned grooves and the shadowed lower edge of the collar
    g.fillStyle = 'rgba(0,0,0,0.22)';
    for (let y = 862; y < ky - 2; y += big ? 6 : 8) g.fillRect(x - cw, y, cw * 2, 0.8);
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.fillRect(x - cw + 1, 857.6, cw * 2 - 2, 1);
    g.fillStyle = 'rgba(0,0,0,0.4)';
    g.fillRect(x - cw, ky - 1, cw * 2, 1.4);
    g.fillStyle = lin(g, x - kw, 0, x + kw, 0, [[0, '#050505'], [0.28, '#3e4042'], [0.45, '#2a2b2d'], [0.8, '#101011'], [1, '#000']]);
    rr(g, x - kw, ky, x + kw, 906, 4);
    g.fill();
    g.save();
    rr(g, x - kw, ky, x + kw, 906, 4);
    g.clip();
    g.lineWidth = 0.9;
    for (let k = -kw; k <= kw; k += 2.6) {
      const sh = 1 - Math.abs(k) / (kw + 3);
      g.strokeStyle = 'rgba(0,0,0,0.75)';
      g.beginPath(); g.moveTo(x + k, ky); g.lineTo(x + k, 902); g.stroke();
      g.strokeStyle = `rgba(255,255,255,${0.16 * sh})`;
      g.beginPath(); g.moveTo(x + k + 0.9, ky); g.lineTo(x + k + 0.9, 902); g.stroke();
    }
    g.fillStyle = lin(g, 0, 900, 0, 906, [[0, 'rgba(255,255,255,0.0)'], [0.4, 'rgba(255,255,255,0.22)'], [1, 'rgba(0,0,0,0.5)']]);
    g.fillRect(x - kw, 900, kw * 2, 6);
    g.restore();
  });
}
function wallQuad(g: Ctx, side: number) {
  const ox0 = HOUSE.x0 + RIM, oy0 = HOUSE.y0 + RIM, ox1 = HOUSE.x1 - RIM, oy1 = HOUSE.y1 - RIM;
  const { x0, y0, x1, y1 } = FLOOR;
  g.beginPath();
  if (side === 0) { g.moveTo(ox0, oy0); g.lineTo(ox1, oy0); g.lineTo(x1, y0); g.lineTo(x0, y0); }
  if (side === 1) { g.moveTo(ox1, oy0); g.lineTo(ox1, oy1); g.lineTo(x1, y1); g.lineTo(x1, y0); }
  if (side === 2) { g.moveTo(ox1, oy1); g.lineTo(ox0, oy1); g.lineTo(x0, y1); g.lineTo(x1, y1); }
  if (side === 3) { g.moveTo(ox0, oy1); g.lineTo(ox0, oy0); g.lineTo(x0, y0); g.lineTo(x0, y1); }
  g.closePath();
}

function chips(g: Ctx, R: () => number, n: number, at: () => [number, number], rmax: number) {
  for (let i = 0; i < n; i++) {
    const [x, y] = at(), r = 0.6 + R() * R() * rmax, rot = R() * 3;
    g.fillStyle = 'rgba(52,70,30,0.9)';
    blotch(g, R, x + 0.4, y + 0.5, r + 0.5, 1 + R(), rot);
    g.fillStyle = R() < 0.7 ? '#a9b0ac' : '#7d6a55';
    blotch(g, R, x, y, r, 1 + R(), rot);
  }
}

function paintHousing(g: Ctx, s: number, R: () => number, deep: boolean) {
  shadow(g, s, () => pHouse(g), 22, 5, 12, 0.55);
  paintKnobs(g, s);
  // rim (top face of the walls)
  g.fillStyle = lin(g, HOUSE.x0, HOUSE.y0, HOUSE.x1, HOUSE.y1, [[0, '#9cf00a'], [0.5, GREEN], [1, '#83d000']]);
  pHouse(g);
  g.fill();
  bevel(g, () => pHouse(g), 2.2, 0.5, 0.35);
  // walls
  g.save();
  pInner(g);
  g.clip();
  const cols = ['#6aad00', '#7fca00', '#8bdc00', '#5f9c00'];
  for (let side = 0; side < 4; side++) {
    g.fillStyle = cols[side];
    wallQuad(g, side);
    g.fill();
  }
  // darker toward the pan, a soft sheen on the lit walls
  g.fillStyle = lin(g, 0, HOUSE.y0 + RIM, 0, FLOOR.y0, [[0, 'rgba(0,30,0,0.0)'], [1, 'rgba(0,30,0,0.28)']]);
  wallQuad(g, 0); g.fill();
  g.fillStyle = lin(g, HOUSE.x0 + RIM, 0, FLOOR.x0, 0, [[0, 'rgba(0,30,0,0.0)'], [1, 'rgba(0,30,0,0.3)']]);
  wallQuad(g, 3); g.fill();
  g.fillStyle = lin(g, HOUSE.x1 - RIM, 0, FLOOR.x1, 0, [[0, 'rgba(255,255,220,0.14)'], [1, 'rgba(0,30,0,0.12)']]);
  wallQuad(g, 1); g.fill();
  g.fillStyle = lin(g, 0, HOUSE.y1 - RIM, 0, FLOOR.y1, [[0, 'rgba(255,255,220,0.18)'], [1, 'rgba(0,30,0,0.10)']]);
  wallQuad(g, 2); g.fill();
  // corner creases
  g.lineWidth = 1.4;
  for (const [a, b, c, d] of [[HOUSE.x0 + RIM, HOUSE.y0 + RIM, FLOOR.x0, FLOOR.y0], [HOUSE.x1 - RIM, HOUSE.y0 + RIM, FLOOR.x1, FLOOR.y0], [HOUSE.x1 - RIM, HOUSE.y1 - RIM, FLOOR.x1, FLOOR.y1], [HOUSE.x0 + RIM, HOUSE.y1 - RIM, FLOOR.x0, FLOOR.y1]]) {
    g.strokeStyle = 'rgba(20,50,0,0.5)';
    g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke();
    g.strokeStyle = 'rgba(210,255,120,0.25)';
    g.beginPath(); g.moveTo(a + 1.2, b); g.lineTo(c + 1.2, d); g.stroke();
  }
  // drip stains down the walls
  for (let i = 0; i < 46; i++) {
    const side = (R() * 4) | 0, t = R();
    g.strokeStyle = `rgba(30,60,0,${0.08 + R() * 0.12})`;
    g.lineWidth = 0.8 + R() * 1.6;
    g.beginPath();
    if (side === 0) { const x = FLOOR.x0 + t * 584; g.moveTo(x, HOUSE.y0 + RIM + R() * 12); g.lineTo(x + (x - 390) * -0.03, FLOOR.y0); }
    else if (side === 2) { const x = FLOOR.x0 + t * 584; g.moveTo(x, HOUSE.y1 - RIM - R() * 12); g.lineTo(x + (x - 390) * -0.03, FLOOR.y1); }
    else if (side === 1) { const y = FLOOR.y0 + t * 616; g.moveTo(HOUSE.x1 - RIM - R() * 12, y); g.lineTo(FLOOR.x1, y + (y - 506) * -0.03); }
    else { const y = FLOOR.y0 + t * 616; g.moveTo(HOUSE.x0 + RIM + R() * 12, y); g.lineTo(FLOOR.x0, y + (y - 506) * -0.03); }
    g.stroke();
  }
  g.restore();

  // pan floor
  g.save();
  pFloor(g);
  g.clip();
  g.fillStyle = lin(g, 0, FLOOR.y0, 0, FLOOR.y1, [[0, '#7cc600'], [0.5, '#86d400'], [1, '#8cdc00']]);
  g.fillRect(FLOOR.x0, FLOOR.y0, 600, 630);
  for (let i = 0; i < 60; i++) {
    const x = FLOOR.x0 + R() * 584, y = FLOOR.y0 + R() * 616, r = 30 + R() * 110;
    g.fillStyle = rad(g, x, y, 0, r, [[0, R() < 0.55 ? 'rgba(30,70,0,0.07)' : 'rgba(220,255,130,0.07)'], [1, 'rgba(120,200,0,0)']]);
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // low pockets
  for (const p of POCKETS) {
    g.fillStyle = rad(g, p.x - p.r * 0.12, p.y - p.r * 0.14, p.r * 0.1, p.r * 1.05, [[0, 'rgba(20,60,0,0.30)'], [0.7, 'rgba(20,60,0,0.20)'], [1, 'rgba(20,60,0,0)']]);
    circ(g, p.x, p.y, p.r * 1.1);
    g.fill();
    g.strokeStyle = 'rgba(225,255,150,0.28)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(p.x, p.y, p.r * 0.94, 0.1, 1.6);
    g.stroke();
  }
  // worn-through paint and scratches
  g.lineWidth = 0.7;
  for (let i = 0; i < 150; i++) {
    const x = FLOOR.x0 + R() * 584, y = FLOOR.y0 + R() * 616, a = R() * TAU, l = 6 + R() * R() * 60;
    g.strokeStyle = R() < 0.6 ? `rgba(215,255,140,${0.12 + R() * 0.2})` : `rgba(40,80,0,${0.12 + R() * 0.2})`;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  chips(g, R, 50, () => [FLOOR.x0 + R() * 584, FLOOR.y0 + R() * 616], 3.2);
  chips(g, R, 26, () => [OUTLET.x + (R() - 0.5) * 90, OUTLET.y + (R() - 0.7) * 60], 3.4);
  chips(g, R, 40, () => [590 + R() * 90, 530 + R() * 280], 3);
  // contact shadow all round
  g.strokeStyle = 'rgba(15,45,0,0.42)';
  g.shadowColor = 'rgba(15,45,0,0.6)';
  g.shadowBlur = 16 * s;
  g.lineWidth = 6;
  rr(g, FLOOR.x0 - 3, FLOOR.y0 - 3, FLOOR.x1 + 3, FLOOR.y1 + 3, FLOOR.r);
  g.stroke();
  g.restore();
  g.save();
  g.strokeStyle = 'rgba(210,255,120,0.35)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(FLOOR.x0 + 12, FLOOR.y1 + 0.8); g.lineTo(FLOOR.x1 - 12, FLOOR.y1 + 0.8);
  g.moveTo(FLOOR.x1 + 0.8, FLOOR.y0 + 12); g.lineTo(FLOOR.x1 + 0.8, FLOOR.y1 - 12);
  g.stroke();
  g.restore();

  // rim: inner lip, chips at the edges, fasteners, scale marks over the knobs
  g.save();
  pHouse(g);
  g.clip();
  g.strokeStyle = 'rgba(25,60,0,0.55)';
  g.lineWidth = 1.2;
  pInner(g);
  g.stroke();
  g.strokeStyle = 'rgba(220,255,140,0.5)';
  g.lineWidth = 1;
  rr(g, HOUSE.x0 + RIM - 1.4, HOUSE.y0 + RIM - 1.4, HOUSE.x1 - RIM + 1.4, HOUSE.y1 - RIM + 1.4, HOUSE.r - 7);
  g.stroke();
  const edgePt = (): [number, number] => {
    const t = R(), inner = R() < 0.45, o = inner ? RIM - 1 - R() * 2.5 : 0.5 + R() * 2.5, k = (R() * 4) | 0;
    const bias = R() < 0.5 ? 2 : k; // the front edge takes the knocks
    if (bias === 0) return [HOUSE.x0 + 20 + t * 640, HOUSE.y0 + o];
    if (bias === 2) return [HOUSE.x0 + 20 + t * 640, HOUSE.y1 - o];
    if (bias === 1) return [HOUSE.x1 - o, HOUSE.y0 + 20 + t * 672];
    return [HOUSE.x0 + o, HOUSE.y0 + 20 + t * 672];
  };
  chips(g, R, 230, edgePt, 2.4);
  for (const [cx, cy] of [[HOUSE.x0 + 14, HOUSE.y0 + 14], [HOUSE.x1 - 14, HOUSE.y0 + 14], [HOUSE.x1 - 14, HOUSE.y1 - 14], [HOUSE.x0 + 14, HOUSE.y1 - 14]])
    chips(g, R, 14, () => [cx + (R() - 0.5) * 22, cy + (R() - 0.5) * 22], 3.2);
  grain(g, s, 0.05);
  g.restore();
  for (const x of [180, 390, 600]) { screw(g, x, HOUSE.y0 + 7, 3, false, R() * 3); screw(g, x, HOUSE.y1 - 7, 3, false, R() * 3); }
  for (const y of [330, 660]) { screw(g, HOUSE.x1 - 7, y, 3, false, R() * 3); if (!deep) screw(g, HOUSE.x0 + 7, y, 3, false, R() * 3); }
  screw(g, HOUSE.x0 + 7, 300, 3, false, 1);
  g.fillStyle = 'rgba(20,40,0,0.75)';
  for (const x of KNOBS) for (let k = -2; k <= 2; k++) g.fillRect(x + k * 5 - 0.4, HOUSE.y1 - (k === 0 ? 10 : 7), 0.9, k === 0 ? 7 : 4);
  // rating plate on the right rim
  g.save();
  g.translate(HOUSE.x1 - 7, 760);
  g.rotate(Math.PI / 2);
  g.fillStyle = lin(g, -28, 0, 28, 0, [[0, '#c9cdd0'], [0.5, '#eceeef'], [1, '#b5babe']]);
  g.fillRect(-28, -4.5, 56, 9);
  g.fillStyle = '#2b2f33';
  g.font = '600 4.2px "Barlow Condensed", sans-serif';
  g.textBaseline = 'middle';
  g.fillText('TYPE SG-300   230V 50Hz   0.75kW', -25.5, 0.3);
  g.restore();

  if (deep) paintBay(g, s, R);

  // drain outlet in the pan
  g.fillStyle = rad(g, OUTLET.x, OUTLET.y, 8, 30, [[0, 'rgba(15,45,0,0.5)'], [1, 'rgba(15,45,0,0)']]);
  circ(g, OUTLET.x, OUTLET.y, 30);
  g.fill();
  g.fillStyle = rad(g, OUTLET.x - 3, OUTLET.y - 3, 2, 15, [[0, '#f0f2f3'], [0.7, '#a3a9ae'], [1, '#6f767b']]);
  circ(g, OUTLET.x, OUTLET.y, OUTLET.r);
  g.fill();
  g.fillStyle = '#0a0b0a';
  circ(g, OUTLET.x, OUTLET.y, 8.6);
  g.fill();
  g.strokeStyle = '#8a9095';
  g.lineWidth = 1.8;
  g.beginPath();
  g.moveTo(OUTLET.x - 8.6, OUTLET.y); g.lineTo(OUTLET.x + 8.6, OUTLET.y);
  g.moveTo(OUTLET.x, OUTLET.y - 8.6); g.lineTo(OUTLET.x, OUTLET.y + 8.6);
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.6)';
  g.lineWidth = 0.8;
  g.beginPath(); g.arc(OUTLET.x, OUTLET.y, OUTLET.r - 0.6, 3.3, 4.9); g.stroke();
}

/** Closing day: the left side panel is off and the chassis shows. */
function paintBay(g: Ctx, s: number, R: () => number) {
  const y0 = BAY.y0, y1 = BAY.y1 + 34;
  g.save();
  g.beginPath();
  g.rect(HOUSE.x0 - 2, y0, FLOOR.x0 - HOUSE.x0 + 3, y1 - y0);
  g.clip();
  g.fillStyle = '#9a9b97';
  g.fillRect(HOUSE.x0 - 2, y0, 60, y1 - y0);
  g.fillStyle = lin(g, BAY.x0, 0, FLOOR.x0, 0, [[0, '#4f8600'], [0.5, '#6fb400'], [1, '#7cc600']]);
  g.fillRect(BAY.x0, y0, FLOOR.x0 - BAY.x0 + 2, BAY.y1 - y0);
  g.fillStyle = lin(g, 0, y0, 0, y0 + 26, [[0, 'rgba(0,20,0,0.6)'], [1, 'rgba(0,20,0,0)']]);
  g.fillRect(BAY.x0, y0, 50, 26);
  g.fillStyle = lin(g, FLOOR.x0 - 14, 0, FLOOR.x0 + 2, 0, [[0, 'rgba(0,20,0,0)'], [1, 'rgba(0,20,0,0.25)']]);
  g.fillRect(FLOOR.x0 - 14, y0, 16, BAY.y1 - y0);
  chips(g, R, 30, () => [BAY.x0 + R() * 40, y0 + R() * (BAY.y1 - y0)], 3);
  // sill of the frame
  g.fillStyle = lin(g, HOUSE.x0, 0, BAY.x0, 0, [[0, '#93e600'], [1, '#5f9c00']]);
  g.fillRect(HOUSE.x0, y0, BAY.x0 - HOUSE.x0, y1 - y0);
  g.fillStyle = '#6aad00';
  g.fillRect(HOUSE.x0, BAY.y1, FLOOR.x0 - HOUSE.x0, y1 - BAY.y1);
  g.restore();
  // frame posts and the empty panel fixings
  for (const y of [y0 - 4, BAY.y1 + 6]) {
    g.fillStyle = lin(g, HOUSE.x0, y, HOUSE.x0, y + 26, [[0, '#a2f214'], [1, '#79c000']]);
    rr(g, HOUSE.x0, y, FLOOR.x0 - 2, y + 26, 3);
    g.fill();
    bevel(g, () => rr(g, HOUSE.x0, y, FLOOR.x0 - 2, y + 26, 3), 1.2, 0.5, 0.4);
    g.fillStyle = '#0c0d0c';
    circ(g, HOUSE.x0 + 12, y + 13, 2.6); g.fill();
    circ(g, HOUSE.x0 + 36, y + 13, 2.6); g.fill();
  }
  // flex conduit up to the motor housing
  g.save();
  g.lineCap = 'butt';
  g.strokeStyle = '#3a3d40';
  g.lineWidth = 9;
  g.beginPath(); g.moveTo(66, y0 + 22); g.lineTo(66, y0 + 44); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.18)';
  g.lineWidth = 1;
  for (let y = y0 + 23; y < y0 + 44; y += 3) { g.beginPath(); g.moveTo(61.5, y); g.lineTo(70.5, y); g.stroke(); }
  g.restore();
}

function paintMotor(g: Ctx, s: number, R: () => number) {
  shadow(g, s, () => pMotor(g), 12, 5, 8, 0.6);
  g.fillStyle = lin(g, MOTOR.x0, MOTOR.y0, MOTOR.x1, MOTOR.y1, STEEL);
  pMotor(g);
  g.fill();
  g.save();
  pMotor(g);
  g.clip();
  brushed(g, R, MOTOR.x0, MOTOR.y0, MOTOR.x1, MOTOR.y1, false, 900, 0.22);
  // soft reflection band
  g.fillStyle = lin(g, MOTOR.x0, MOTOR.y0, MOTOR.x0 + 120, MOTOR.y1, [[0, 'rgba(255,255,255,0)'], [0.45, 'rgba(255,255,255,0.22)'], [0.55, 'rgba(255,255,255,0.05)'], [1, 'rgba(255,255,255,0)']]);
  g.fillRect(MOTOR.x0, MOTOR.y0, 220, 200);
  g.restore();
  bevel(g, () => pMotor(g), 2.4, 0.85, 0.45);
  // cover plate
  const cx0 = MOTOR.x0 + 13, cy0 = MOTOR.y0 + 13, cx1 = MOTOR.x1 - 13, cy1 = MOTOR.y1 - 13;
  g.fillStyle = 'rgba(0,0,0,0.3)';
  rr(g, cx0 + 0.8, cy0 + 1.2, cx1 + 0.8, cy1 + 1.2, 5);
  g.fill();
  g.fillStyle = lin(g, cx0, cy0, cx1, cy1, [[0, '#cfd3d6'], [0.5, '#bcc1c5'], [1, '#a8aeb3']]);
  rr(g, cx0, cy0, cx1, cy1, 5);
  g.fill();
  g.save();
  rr(g, cx0, cy0, cx1, cy1, 5);
  g.clip();
  brushed(g, R, cx0, cy0, cx1, cy1, true, 600, 0.2);
  g.restore();
  bevel(g, () => rr(g, cx0, cy0, cx1, cy1, 5), 1.2, 0.8, 0.35);
  for (const [x, y] of [[cx0 + 9, cy0 + 9], [cx1 - 9, cy0 + 9], [cx0 + 9, cy1 - 9], [cx1 - 9, cy1 - 9], [(cx0 + cx1) / 2, cy0 + 9], [(cx0 + cx1) / 2, cy1 - 9]]) screw(g, x, y, 4.2, true, R() * 3);
  // louvres
  for (let i = 0; i < 7; i++) {
    const y = cy0 + 100 + i * 9;
    g.fillStyle = '#16181a';
    rr(g, cx0 + 20, y, cx0 + 82, y + 4.2, 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.fillRect(cx0 + 21, y + 4.4, 60, 0.9);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(cx0 + 21, y - 1.2, 60, 1);
  }
  // isolator switch
  const sx = cx1 - 46, sy = cy0 + 60;
  g.fillStyle = 'rgba(0,0,0,0.35)';
  rr(g, sx - 26, sy - 25, sx + 28, sy + 29, 4); g.fill();
  g.fillStyle = '#f0c400';
  rr(g, sx - 27, sy - 27, sx + 27, sy + 27, 4); g.fill();
  bevel(g, () => rr(g, sx - 27, sy - 27, sx + 27, sy + 27, 4), 1, 0.5, 0.3);
  g.fillStyle = '#1b1c1e';
  g.font = '600 6px "Barlow Condensed", sans-serif';
  g.textAlign = 'center';
  g.fillText('O', sx - 19, sy - 17);
  g.fillText('I', sx, sy - 19.5);
  g.fillStyle = 'rgba(0,0,0,0.4)';
  circ(g, sx + 1.5, sy + 3, 17); g.fill();
  g.fillStyle = rad(g, sx - 4, sy - 5, 1, 19, [[0, '#ff5a4a'], [0.7, '#c91a12'], [1, '#8a0e08']]);
  circ(g, sx, sy, 16); g.fill();
  g.save();
  g.translate(sx, sy);
  g.rotate(-0.0);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  rr(g, -5, -17.5, 7, 19.5, 3); g.fill();
  g.fillStyle = lin(g, -6, 0, 6, 0, [[0, '#ff6a5a'], [0.5, '#e02a20'], [1, '#9c120b']]);
  rr(g, -6, -19, 6, 19, 3); g.fill();
  g.fillStyle = '#fff';
  g.fillRect(-0.8, -16, 1.6, 9);
  g.restore();
  // warning label
  const lx = cx0 + 50, ly = cy0 + 52;
  g.fillStyle = '#f2c500';
  g.strokeStyle = '#17181a';
  g.lineWidth = 2.6;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(lx, ly - 24); g.lineTo(lx + 25, ly + 18); g.lineTo(lx - 25, ly + 18); g.closePath();
  g.fill(); g.stroke();
  g.fillStyle = '#17181a';
  g.beginPath();
  g.moveTo(lx + 3, ly - 12); g.lineTo(lx - 6, ly + 3); g.lineTo(lx - 0.5, ly + 3); g.lineTo(lx - 4, ly + 14); g.lineTo(lx + 7, ly - 1.5); g.lineTo(lx + 1, ly - 1.5); g.closePath();
  g.fill();
  // rating plate
  g.fillStyle = '#e3e5e6';
  g.fillRect(cx0 + 98, cy0 + 110, 74, 44);
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 0.6;
  g.strokeRect(cx0 + 98, cy0 + 110, 74, 44);
  g.fillStyle = '#2a2d30';
  g.textAlign = 'left';
  g.font = '600 5.4px "Barlow Condensed", sans-serif';
  ['MOTOR 3~   IP54', '230/400 V   50 Hz', '0.75 kW   2.9 A', '2800 min⁻¹   S1'].forEach((t, i) => g.fillText(t, cx0 + 103, cy0 + 120 + i * 9));
  for (const [x, y] of [[cx0 + 101, cy0 + 113], [cx0 + 169, cy0 + 113], [cx0 + 101, cy0 + 151], [cx0 + 169, cy0 + 151]]) { g.fillStyle = '#8d9398'; circ(g, x, y, 1.1); g.fill(); }
  // cable gland
  const gx = cx0 + 34, gy = cy0 + 20;
  g.fillStyle = 'rgba(0,0,0,0.4)'; circ(g, gx + 1.5, gy + 2.5, 11); g.fill();
  g.fillStyle = '#2b2d30';
  g.beginPath();
  for (let i = 0; i < 6; i++) g.lineTo(gx + Math.cos((i * TAU) / 6) * 10.5, gy + Math.sin((i * TAU) / 6) * 10.5);
  g.fill();
  g.fillStyle = rad(g, gx - 2, gy - 2, 0, 8, [[0, '#5a5d61'], [1, '#17181a']]);
  circ(g, gx, gy, 6.5); g.fill();
}

function paintPulley(g: Ctx, s: number, R: () => number) {
  const { x, y, r } = PULLEY;
  shadow(g, s, () => circ(g, x, y, r), 12, 5, 8, 0.6);
  g.fillStyle = '#4b4f53';
  circ(g, x, y, r); g.fill();
  // V grooves
  const rings: [number, string, number][] = [
    [r - 1.2, '#9aa0a5', 2.4], [r - 4.5, '#25282b', 4.4], [r - 8.6, '#8a9095', 3.2], [r - 12.6, '#1d2022', 4.6],
    [r - 16.8, '#878d92', 3.2], [r - 20.8, '#1d2022', 4.6], [r - 24.6, '#9aa0a5', 3],
  ];
  for (const [rr2, c, w] of rings) { g.strokeStyle = c; g.lineWidth = w; circ(g, x, y, rr2); g.stroke(); }
  // lit side of each groove wall
  g.lineWidth = 1;
  for (const rr2 of [r - 2.6, r - 10.4, r - 18.6]) {
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.beginPath(); g.arc(x, y, rr2, 2.6, 4.6); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.22)';
    g.beginPath(); g.arc(x, y, rr2, -0.4, 1.0); g.stroke();
  }
  // web
  const wr = r - 26.5;
  const cg = g.createConicGradient(0.4, x, y);
  for (const [o, c] of [[0, '#7d8388'], [0.12, '#b9bec2'], [0.25, '#70767b'], [0.4, '#5d6368'], [0.6, '#a9aeb3'], [0.75, '#6b7176'], [0.9, '#5d6368'], [1, '#7d8388']] as [number, string][]) cg.addColorStop(o, c);
  g.fillStyle = cg;
  circ(g, x, y, wr); g.fill();
  g.save();
  circ(g, x, y, wr); g.clip();
  g.lineWidth = 0.5;
  for (let i = 0; i < 160; i++) {
    const rr2 = 26 + R() * (wr - 26), a = R() * TAU;
    g.strokeStyle = R() < 0.5 ? `rgba(255,255,255,${R() * 0.2})` : `rgba(10,14,18,${R() * 0.25})`;
    g.beginPath(); g.arc(x, y, rr2, a, a + 0.4 + R() * 1.6); g.stroke();
  }
  g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 3;
  circ(g, x, y, wr); g.stroke();
  g.restore();
  // hub
  g.fillStyle = 'rgba(0,0,0,0.4)'; circ(g, x + 1.5, y + 2.5, 28); g.fill();
  const hg = g.createConicGradient(-0.9, x, y);
  for (const [o, c] of [[0, '#f6f7f8'], [0.14, '#b5bbc0'], [0.3, '#8a9096'], [0.5, '#eef0f1'], [0.66, '#a4aaaf'], [0.82, '#858b91'], [1, '#f6f7f8']] as [number, string][]) hg.addColorStop(o, c);
  g.fillStyle = hg;
  circ(g, x, y, 26); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 1; circ(g, x, y, 25.4); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1; circ(g, x, y, 17); g.stroke();
  g.fillStyle = rad(g, x - 2, y - 3, 1, 13, [[0, '#d9dcdf'], [1, '#7c8388']]);
  circ(g, x, y, 11); g.fill();
  g.strokeStyle = '#2c3034'; g.lineWidth = 1; circ(g, x, y, 11); g.stroke();
  g.fillStyle = '#1e2124';
  g.fillRect(x - 2.6, y - 15, 5.2, 6);
  screw(g, x + 19.5, y + 6, 2.6, true, 0.3);
}

function paintRails(g: Ctx, s: number) {
  for (const r of RAILS) {
    shadow(g, s, () => { g.beginPath(); g.rect(r.x, RAIL_Y0, r.w, RAIL_Y1 - RAIL_Y0); }, 5, 3, 4, 0.5);
    g.fillStyle = lin(g, r.x, 0, r.x + r.w, 0, ROD_STOPS);
    g.fillRect(r.x, RAIL_Y0, r.w, RAIL_Y1 - RAIL_Y0);
    for (const y of [RAIL_Y0 - 5, RAIL_Y1 - 9]) {
      g.fillStyle = lin(g, r.x - 4, y, r.x + r.w + 4, y + 14, STEEL);
      rr(g, r.x - 4, y, r.x + r.w + 4, y + 14, 2.5);
      g.fill();
      bevel(g, () => rr(g, r.x - 4, y, r.x + r.w + 4, y + 14, 2.5), 1, 0.8, 0.4);
      screw(g, r.x + r.w / 2, y + 7, 2.6);
    }
  }
  // dimpled stainless wear strip along the right wall, where the ski rides in
  const x0 = 688, x1 = 710, y0 = 424, y1 = 694;
  shadow(g, s, () => rr(g, x0, y0, x1, y1, 2), 4, 2, 3, 0.45);
  g.fillStyle = lin(g, x0, 0, x1, 0, [[0, '#8d949a'], [0.3, '#e4e7e9'], [0.55, '#bcc2c7'], [1, '#7b8288']]);
  rr(g, x0, y0, x1, y1, 2);
  g.fill();
  for (let y = y0 + 6, row = 0; y < y1 - 3; y += 5.2, row++)
    for (let x = x0 + 4 + (row % 2) * 2.6; x < x1 - 2; x += 5.2) {
      g.fillStyle = 'rgba(40,46,52,0.42)';
      circ(g, x + 0.5, y + 0.6, 1.35); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.75)';
      circ(g, x - 0.3, y - 0.3, 1); g.fill();
    }
  bevel(g, () => rr(g, x0, y0, x1, y1, 2), 1, 0.8, 0.45);
  for (const y of [y0 + 3.2, y1 - 3.2]) screw(g, (x0 + x1) / 2, y, 2.2, false);
}

// ------------------------------------------------------------------ upper parts
function paintUpper(g: Ctx, s: number, R: () => number, deep: boolean) {
  if (deep) paintBelt(g, s);
  // cast shadows
  shadow(g, s, () => pRods(g), 5, 4, 7, 0.45);
  for (const e of [0, 1]) bracketAt(g, e, () => shadow(g, s, () => rr(g, -20, -31, 20, 31, 4), 7, 4, 6, 0.5));
  shadow(g, s, () => pCarr(g), 10, 5, 8, 0.55);
  // rods
  g.save();
  g.translate(ROD.ax, ROD.ay);
  g.rotate(ROD_ANGLE);
  for (const sg of [-1, 1]) {
    const y = sg * ROD.off;
    g.fillStyle = lin(g, 0, y - ROD.r, 0, y + ROD.r, ROD_STOPS);
    g.fillRect(0, y - ROD.r, ROD_LEN, ROD.r * 2);
    // shaft collars
    for (const t of sg < 0 ? [150, 362] : [236]) {
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(t + 1, y - ROD.r - 2, 16, ROD.r * 2 + 6);
      g.fillStyle = lin(g, 0, y - ROD.r - 4, 0, y + ROD.r + 4, [[0, '#4a4f54'], [0.2, '#c3c8cc'], [0.38, '#ffffff'], [0.6, '#b0b6bb'], [0.85, '#60666b'], [1, '#2c3035']]);
      rr(g, t, y - ROD.r - 4, t + 15, y + ROD.r + 4, 1.5);
      g.fill();
      g.fillStyle = '#1c1f22';
      circ(g, t + 7.5, y - 1.5, 2); g.fill();
    }
  }
  g.restore();
  for (const e of [0, 1])
    bracketAt(g, e, () => {
      g.fillStyle = lin(g, -20, -31, 20, 31, STEEL);
      rr(g, -20, -31, 20, 31, 4);
      g.fill();
      g.save();
      rr(g, -20, -31, 20, 31, 4);
      g.clip();
      brushed(g, R, -20, -31, 20, 31, true, 120, 0.25);
      g.restore();
      bevel(g, () => rr(g, -20, -31, 20, 31, 4), 1.6, 0.85, 0.45);
      for (const y of [-ROD.off, ROD.off]) {
        g.fillStyle = '#14161a'; circ(g, e ? -20 : 20, y, ROD.r + 0.5); g.fill();
      }
      screw(g, 0, -24, 3.6); screw(g, 0, 24, 3.6); screw(g, 0, 0, 3.6);
    });

  // carriage / clamp block
  g.fillStyle = lin(g, CARR.x0, CARR.y0, CARR.x1, CARR.y1, [[0, '#e6e9eb'], [0.35, '#b9bfc4'], [0.6, '#d0d4d7'], [1, '#939aa0']]);
  pCarr(g);
  g.fill();
  g.save();
  pCarr(g);
  g.clip();
  brushed(g, R, CARR.x0, CARR.y0, CARR.x1, CARR.y1, false, 700, 0.24);
  // milled step
  g.fillStyle = 'rgba(0,0,0,0.10)';
  g.fillRect(CARR.x0, CARR.y0 + 96, 140, 48);
  g.fillStyle = 'rgba(255,255,255,0.7)';
  g.fillRect(CARR.x0, CARR.y0 + 95.2, 140, 1);
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.fillRect(CARR.x0, CARR.y0 + 96.2, 140, 1.2);
  g.restore();
  bevel(g, () => pCarr(g), 2.2, 0.9, 0.45);
  // slot the ski edge runs through
  g.save();
  g.globalCompositeOperation = 'destination-out';
  pSlot(g);
  g.fill();
  g.restore();
  g.save();
  pSlot(g);
  g.clip();
  g.fillStyle = lin(g, 0, SLOT.y0, 0, SLOT.y0 + 9, [[0, 'rgba(0,0,0,0.75)'], [1, 'rgba(0,0,0,0)']]);
  g.fillRect(SLOT.x0, SLOT.y0, 110, 9);
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 1;
  rr(g, SLOT.x0 - 0.8, SLOT.y0 - 0.2, SLOT.x1 + 0.8, SLOT.y1 + 1, 9.5);
  g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.5)';
  pSlot(g);
  g.stroke();
  // edge-angle scale
  g.fillStyle = '#22262a';
  g.font = '600 6.5px "Barlow Condensed", sans-serif';
  g.textAlign = 'center';
  for (let i = 0; i <= 20; i++) {
    const x = SLOT.x0 + 8 + i * 4.6, major = i % 5 === 0;
    g.fillRect(x - 0.35, SLOT.y1 + 4, 0.7, major ? 6 : 3.4);
    if (major) g.fillText(String(86 + i / 5), x, SLOT.y1 + 17.5);
  }
  for (const [x, y] of [[CARR.x0 + 11, CARR.y0 + 11], [CARR.x1 - 11, CARR.y0 + 11], [CARR.x0 + 11, CARR.y1 - 11], [CARR.x1 - 11, CARR.y1 - 11]]) screw(g, x, y, 4.6, true, R() * 3);
  // clamp lever
  const kx = CARR.x0 + 96, ky = CARR.y0 + 30;
  g.fillStyle = 'rgba(0,0,0,0.4)'; circ(g, kx + 2, ky + 3, 13); g.fill();
  g.save();
  g.translate(kx, ky);
  g.rotate(-0.5);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  rr(g, -3, -3, 43, 7, 4); g.fill();
  g.fillStyle = lin(g, 0, -5, 0, 5, [[0, '#f0f2f3'], [0.5, '#a9afb4'], [1, '#676d73']]);
  rr(g, -4, -5, 40, 5, 4); g.fill();
  g.fillStyle = lin(g, 0, -6, 0, 6, [[0, '#444'], [0.4, '#1b1b1c'], [1, '#000']]);
  rr(g, 26, -6.5, 46, 6.5, 5); g.fill();
  g.restore();
  g.fillStyle = rad(g, kx - 3, ky - 3, 1, 13, [[0, '#fafbfb'], [0.6, '#a4aaaf'], [1, '#5f656b']]);
  circ(g, kx, ky, 11); g.fill();
  g.fillStyle = '#23262a';
  g.beginPath();
  for (let i = 0; i < 6; i++) g.lineTo(kx + Math.cos((i * TAU) / 6) * 5, ky + Math.sin((i * TAU) / 6) * 5);
  g.fill();
  // rail bushings
  for (const r of RAILS)
    for (const y of [CARR.y0 - 4, CARR.y1 - 5]) {
      g.fillStyle = lin(g, r.x - 5, 0, r.x + r.w + 5, 0, [[0, '#3f4449'], [0.3, '#d6dadd'], [0.5, '#f2f4f5'], [0.8, '#6c7277'], [1, '#2c3035']]);
      rr(g, r.x - 5, y, r.x + r.w + 5, y + 9, 2);
      g.fill();
    }

  // splash guard over the top of the disc
  g.save();
  g.translate(0, 0);
  shadow(g, s, () => pGuard(g), 9, 4, 7, 0.55);
  const gg = g.createConicGradient(0, DISC.x, DISC.y);
  for (const [o, c] of [[0, '#c5cace'], [0.78, '#aeb4b9'], [0.84, '#f1f3f4'], [0.9, '#b9bfc3'], [0.96, '#dfe2e4'], [1, '#c5cace']] as [number, string][]) gg.addColorStop(o, c);
  g.fillStyle = gg;
  pGuard(g);
  g.fill();
  pGuard(g);
  g.clip();
  g.lineWidth = 0.5;
  for (let i = 0; i < 260; i++) {
    const r = GUARD.r0 + R() * (GUARD.r1 - GUARD.r0), a = GUARD.a0 + R() * (GUARD.a1 - GUARD.a0);
    g.strokeStyle = R() < 0.5 ? `rgba(255,255,255,${R() * 0.3})` : `rgba(20,26,32,${R() * 0.25})`;
    g.beginPath(); g.arc(DISC.x, DISC.y, r, a, a + 0.05 + R() * 0.3); g.stroke();
  }
  // rolled outer lip
  g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1.4;
  g.beginPath(); g.arc(DISC.x, DISC.y, GUARD.r1 - 6, GUARD.a0, GUARD.a1); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 1.2;
  g.beginPath(); g.arc(DISC.x, DISC.y, GUARD.r1 - 7.6, GUARD.a0, GUARD.a1); g.stroke();
  g.restore();
  bevel(g, () => pGuard(g), 1.6, 0.85, 0.45);
  for (const a of [GUARD.a0 + 0.14, (GUARD.a0 + GUARD.a1) / 2, GUARD.a1 - 0.14]) screw(g, DISC.x + Math.cos(a) * (GUARD.r1 - 14), DISC.y + Math.sin(a) * (GUARD.r1 - 14), 3.4, true, R() * 3);
}

function paintBelt(g: Ctx, s: number) {
  const a = PULLEY, b = DRIVE, dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  const base = Math.atan2(dy, dx), off = Math.acos((a.r - 7 - b.r) / d);
  const ra = a.r - 7;
  const path = () => {
    g.beginPath();
    g.arc(a.x, a.y, ra, base + off, base - off + TAU);
    g.arc(b.x, b.y, b.r, base - off, base + off);
    g.closePath();
  };
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = 6 * s;
  g.shadowOffsetX = 3 * s;
  g.shadowOffsetY = 5 * s;
  g.strokeStyle = '#1b1c1e';
  g.lineWidth = 12;
  g.lineJoin = 'round';
  path();
  g.stroke();
  g.restore();
  g.strokeStyle = '#2c2d30'; g.lineWidth = 9; path(); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 1.2; path(); g.stroke();
  g.setLineDash([2, 5]);
  g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 9; path(); g.stroke();
  g.setLineDash([]);
  // drive pulley
  g.fillStyle = '#4a4e52'; circ(g, b.x, b.y, b.r - 5); g.fill();
  g.fillStyle = rad(g, b.x - 2, b.y - 3, 1, 12, [[0, '#f0f2f3'], [1, '#70777c']]);
  circ(g, b.x, b.y, 9); g.fill();
  g.fillStyle = '#1c1f22'; circ(g, b.x, b.y, 3); g.fill();
}

// -------------------------------------------------------------------------- disc
function paintDiscBack(g: Ctx, s: number) {
  shadow(g, s, () => circ(g, DISC.x, DISC.y, DISC.r), 12, 5, 8, 0.6);
  g.fillStyle = rad(g, DISC.x - 30, DISC.y - 40, 10, DISC.r, [[0, '#2a78e4'], [0.6, '#1a5cc4'], [1, '#123f8e']]);
  circ(g, DISC.x, DISC.y, DISC.r - 1);
  g.fill();
  g.strokeStyle = 'rgba(8,24,60,0.6)';
  g.lineWidth = 1.2;
  for (let i = 0; i < 8; i++) { const a = (i * TAU) / 8 + 0.2; circ(g, DISC.x + Math.cos(a) * 72, DISC.y + Math.sin(a) * 72, 4); g.stroke(); }
}

function paintDisc(s: number, R: () => number) {
  const size = DISC.r * 2 + 8, [c, g] = mk(size, size, s);
  g.translate(size / 2, size / 2);
  // rubber rim
  g.fillStyle = '#17181a';
  circ(g, 0, 0, DISC.r); g.fill();
  g.lineWidth = 0.6;
  for (let i = 0; i < 220; i++) {
    const a = R() * TAU, r = DISC.rimIn + 1 + R() * 12;
    g.strokeStyle = `rgba(150,150,145,${R() * 0.22})`;
    g.beginPath(); g.arc(0, 0, r, a, a + 0.05 + R() * 0.5); g.stroke();
  }
  g.strokeStyle = 'rgba(255,255,255,0.13)'; g.lineWidth = 1.5; circ(g, 0, 0, DISC.r - 3.5); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = 1.2; circ(g, 0, 0, DISC.rimIn + 0.6); g.stroke();
  // steel face
  g.fillStyle = '#b3b4b1';
  circ(g, 0, 0, DISC.rimIn); g.fill();
  g.save();
  circ(g, 0, 0, DISC.rimIn); g.clip();
  g.lineWidth = 0.5;
  for (let i = 0; i < 1500; i++) {
    const r = 14 + R() * (DISC.rimIn - 14), a = R() * TAU;
    g.strokeStyle = R() < 0.5 ? `rgba(255,255,255,${R() * 0.3})` : `rgba(30,36,42,${R() * 0.26})`;
    g.beginPath(); g.arc(0, 0, r, a, a + 0.1 + R() * 1.2); g.stroke();
  }
  // grinding wear band
  g.strokeStyle = 'rgba(70,76,82,0.20)'; g.lineWidth = 16; circ(g, 0, 0, 114); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 3; circ(g, 0, 0, 104); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 2; circ(g, 0, 0, DISC.rimIn); g.stroke();
  g.restore();
  // tarnish: warm bloom toward the hub, a darker band where the stone rides
  g.save();
  circ(g, 0, 0, DISC.rimIn); g.clip();
  g.fillStyle = rad(g, -10, 8, 20, DISC.rimIn, [[0, 'rgba(120,92,52,0.30)'], [0.45, 'rgba(126,100,60,0.16)'], [0.8, 'rgba(60,58,54,0.10)'], [1, 'rgba(40,40,40,0.16)']]);
  g.fillRect(-DISC.r, -DISC.r, DISC.r * 2, DISC.r * 2);
  for (let i = 0; i < 26; i++) {
    const a = R() * TAU, r = 30 + R() * 80;
    g.fillStyle = `rgba(108,84,48,${0.03 + R() * 0.05})`;
    circ(g, Math.cos(a) * r, Math.sin(a) * r, 8 + R() * 22); g.fill();
  }
  g.restore();
  // rotation arrow: a white label stuck near the rim
  g.save();
  {
    const am = 2.3, r = 110;
    g.translate(Math.cos(am) * r, Math.sin(am) * r);
    g.rotate(am + Math.PI / 2);
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.beginPath(); g.roundRect(-25, -12, 52, 27, 2.5); g.fill();
    g.fillStyle = lin(g, -26, -14, 26, 14, [[0, '#f4f3ee'], [0.6, '#e4e3dc'], [1, '#cfcec6']]);
    g.beginPath(); g.roundRect(-26, -13.5, 52, 27, 2.5); g.fill();
    g.strokeStyle = 'rgba(60,60,55,0.35)'; g.lineWidth = 0.7;
    g.beginPath(); g.roundRect(-26, -13.5, 52, 27, 2.5); g.stroke();
    g.strokeStyle = '#17181a'; g.fillStyle = '#17181a'; g.lineWidth = 2.6; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-16, 5); g.quadraticCurveTo(0, -9, 12, 2); g.stroke();
    g.beginPath(); g.moveTo(19, 8); g.lineTo(6.5, 6.5); g.lineTo(14.5, -3.5); g.closePath(); g.fill();
    // lifted corner and scuffs
    g.fillStyle = 'rgba(120,120,112,0.35)';
    g.beginPath(); g.moveTo(26, -13.5); g.lineTo(19, -13.5); g.lineTo(26, -7); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(90,90,84,0.3)'; g.lineWidth = 0.6;
    for (let i = 0; i < 7; i++) { const x = -24 + R() * 46, y = -11 + R() * 22; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 3 + R() * 6, y + (R() - 0.5) * 2); g.stroke(); }
  }
  g.restore();
  // holes
  for (let q = 0; q < 4; q++) {
    const a = Math.PI / 4 + (q * TAU) / 4, hx = Math.cos(a) * DISC.holeDist, hy = Math.sin(a) * DISC.holeDist;
    g.save();
    g.globalCompositeOperation = 'destination-out';
    circ(g, hx, hy, DISC.holeR); g.fill();
    g.restore();
    g.strokeStyle = 'rgba(240,243,245,0.9)'; g.lineWidth = 1.6; circ(g, hx, hy, DISC.holeR + 1.4); g.stroke();
    g.strokeStyle = 'rgba(20,24,28,0.75)'; g.lineWidth = 1.6; circ(g, hx, hy, DISC.holeR + 0.2); g.stroke();
  }
  // hub: plain turned face, small washer and a countersunk bolt
  g.fillStyle = rad(g, -4, -5, 2, DISC.hubR, [[0, '#c9c6bd'], [0.7, '#a9a69c'], [1, '#8e8b82']]);
  circ(g, 0, 0, DISC.hubR); g.fill();
  g.strokeStyle = 'rgba(40,36,30,0.3)'; g.lineWidth = 0.7;
  for (const r of [DISC.hubR - 0.5, DISC.hubR - 5, DISC.hubR - 9]) { circ(g, 0, 0, r); g.stroke(); }
  g.fillStyle = 'rgba(0,0,0,0.4)'; circ(g, 1.2, 2, 17); g.fill();
  const hg = g.createConicGradient(0.6, 0, 0);
  for (const [o, cc] of [[0, '#eef0f1'], [0.18, '#a2a8ad'], [0.36, '#d9dcde'], [0.55, '#8d9499'], [0.75, '#e3e6e8'], [1, '#eef0f1']] as [number, string][]) hg.addColorStop(o, cc);
  g.fillStyle = hg; circ(g, 0, 0, 16); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 1; circ(g, 0, 0, 16); g.stroke();
  g.fillStyle = rad(g, -1.5, -2, 1, 9, [[0, '#e3e6e8'], [1, '#7f868c']]);
  circ(g, 0, 0, 8.5); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 0.8; circ(g, 0, 0, 8.5); g.stroke();
  g.fillStyle = '#1c1f22';
  g.beginPath();
  for (let i = 0; i < 6; i++) g.lineTo(Math.cos((i * TAU) / 6 + 0.26) * 4.6, Math.sin((i * TAU) / 6 + 0.26) * 4.6);
  g.fill();
  return c;
}

// ---------------------------------------------------------------------------- lid
function paintLid(s: number, R: () => number) {
  const [c, g] = mk(LID.w, LID.h, s);
  g.translate(-LID.x, -LID.y);
  const x0 = HOUSE.x0 - 5, y0 = HOUSE.y0 - 2, x1 = HOUSE.x1 + 5, y1 = HOUSE.y1 + 7;
  const body = () => rr(g, x0, y0, x1, y1, 30);
  shadow(g, s, body, 16, 3, 9, 0.5);
  g.fillStyle = lin(g, x0, y0, x1, y1, [[0, '#a0f20c'], [0.45, GREEN], [1, '#80cc00']]);
  body();
  g.fill();
  g.save();
  body();
  g.clip();
  for (let i = 0; i < 50; i++) {
    const x = x0 + R() * 690, y = y0 + R() * 720, r = 40 + R() * 140;
    g.fillStyle = rad(g, x, y, 0, r, [[0, R() < 0.5 ? 'rgba(30,70,0,0.06)' : 'rgba(225,255,150,0.07)'], [1, 'rgba(120,200,0,0)']]);
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // broad sheen across the sheet metal
  g.fillStyle = lin(g, x0, y0, x0 + 500, y1, [[0, 'rgba(255,255,255,0)'], [0.42, 'rgba(255,255,230,0.13)'], [0.5, 'rgba(255,255,230,0.02)'], [1, 'rgba(255,255,255,0)']]);
  g.fillRect(x0, y0, 700, 730);
  g.restore();
  bevel(g, body, 2.6, 0.55, 0.4);
  // pressed panel
  const px0 = x0 + 44, py0 = y0 + 52, px1 = x1 - 44, py1 = y1 - 96;
  const panel = () => rr(g, px0, py0, px1, py1, 20);
  g.save();
  panel();
  g.clip();
  g.fillStyle = 'rgba(20,60,0,0.06)';
  g.fillRect(px0, py0, 620, 620);
  g.restore();
  bevel(g, panel, 3, 0.4, 0.42);
  // scratches and scuffs
  g.save();
  body();
  g.clip();
  g.lineWidth = 0.7;
  for (let i = 0; i < 260; i++) {
    const x = x0 + R() * 690, y = y0 + R() * 720, a = R() * TAU, l = 5 + R() * R() * 90;
    g.strokeStyle = R() < 0.6 ? `rgba(225,255,160,${0.1 + R() * 0.22})` : `rgba(40,80,0,${0.1 + R() * 0.2})`;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  chips(g, R, 120, () => (R() < 0.5 ? [x0 + R() * 690, R() < 0.3 ? y0 + R() * 5 : y1 - R() * 6] : [R() < 0.5 ? x0 + R() * 5 : x1 - R() * 5, y0 + R() * 720]), 2.6);
  chips(g, R, 50, () => [300 + R() * 180, y1 - 80 + R() * 60], 2.6);
  chips(g, R, 30, () => [x0 + R() * 690, y0 + R() * 720], 2.2);
  grain(g, s, 0.05);
  g.restore();
  // hinges
  for (const hx of [150, 390, 630]) {
    g.fillStyle = lin(g, 0, y0 - 6, 0, y0 + 12, [[0, '#4a4f54'], [0.3, '#e9eced'], [0.6, '#a3a9ae'], [1, '#3b4045']]);
    rr(g, hx - 34, y0 - 5, hx + 34, y0 + 11, 3); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.45)';
    for (const k of [-12, 12]) g.fillRect(hx + k - 0.5, y0 - 5, 1, 16);
    g.fillStyle = lin(g, 0, y0 + 11, 0, y0 + 36, STEEL);
    rr(g, hx - 26, y0 + 11, hx + 26, y0 + 36, 3); g.fill();
    bevel(g, () => rr(g, hx - 26, y0 + 11, hx + 26, y0 + 36, 3), 1, 0.8, 0.4);
    screw(g, hx - 15, y0 + 24, 3.4); screw(g, hx + 15, y0 + 24, 3.4);
  }
  // handle
  const hy = y1 - 62;
  for (const hx of [316, 464]) {
    g.fillStyle = '#17181a'; rr(g, hx - 11, hy - 14, hx + 11, hy + 14, 4); g.fill();
    bevel(g, () => rr(g, hx - 11, hy - 14, hx + 11, hy + 14, 4), 1, 0.25, 0.5);
  }
  shadow(g, s, () => rr(g, 300, hy - 8, 480, hy + 8, 8), 8, 3, 9, 0.5);
  g.fillStyle = lin(g, 0, hy - 8, 0, hy + 8, [[0, '#51565b'], [0.22, '#dfe2e4'], [0.4, '#ffffff'], [0.62, '#a9afb4'], [1, '#3a3f44']]);
  rr(g, 300, hy - 8, 480, hy + 8, 8); g.fill();
  // draw latches
  for (const lx of [92, 688]) {
    g.fillStyle = lin(g, lx - 16, 0, lx + 16, 0, STEEL);
    rr(g, lx - 16, y1 - 54, lx + 16, y1 + 2, 4); g.fill();
    bevel(g, () => rr(g, lx - 16, y1 - 54, lx + 16, y1 + 2, 4), 1.2, 0.85, 0.45);
    g.fillStyle = lin(g, lx - 9, 0, lx + 9, 0, [[0, '#6b7176'], [0.4, '#f2f4f5'], [1, '#7b8186']]);
    rr(g, lx - 9, y1 - 44, lx + 9, y1 - 12, 3); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 0.8;
    rr(g, lx - 9, y1 - 44, lx + 9, y1 - 12, 3); g.stroke();
    screw(g, lx, y1 - 49, 2.2, false, 0.4);
  }
  // safety labels
  const sx = x0 + 96, sy = y1 - 62;
  g.fillStyle = '#f2c500'; g.strokeStyle = '#17181a'; g.lineWidth = 2.6; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(sx, sy - 20); g.lineTo(sx + 21, sy + 15); g.lineTo(sx - 21, sy + 15); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#17181a';
  g.fillRect(sx - 1.6, sy - 9, 3.2, 14); circ(g, sx, sy + 9.5, 2); g.fill();
  g.fillStyle = '#1658b8'; circ(g, sx + 50, sy + 1, 18); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 2.4;
  g.beginPath(); g.ellipse(sx + 43, sy + 1, 5.5, 4.5, 0, 0, TAU); g.ellipse(sx + 57, sy + 1, 5.5, 4.5, 0, 0, TAU); g.stroke();
  g.beginPath(); g.moveTo(sx + 48.5, sy); g.lineTo(sx + 51.5, sy); g.stroke();
  // maker's plate
  g.fillStyle = lin(g, x1 - 170, y1 - 86, x1 - 60, y1 - 44, [[0, '#d5d8da'], [0.5, '#f0f1f2'], [1, '#b9bec2']]);
  rr(g, x1 - 172, y1 - 86, x1 - 64, y1 - 44, 2); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 0.6; rr(g, x1 - 172, y1 - 86, x1 - 64, y1 - 44, 2); g.stroke();
  g.fillStyle = '#25282b';
  g.textAlign = 'left';
  g.font = '600 9px "Barlow Condensed", sans-serif';
  g.fillText('SIDE EDGE GRINDER', x1 - 165, y1 - 73);
  g.font = '500 6.5px "Barlow Condensed", sans-serif';
  g.fillText('TYPE SG-300      No. 04417', x1 - 165, y1 - 62);
  g.fillText('230 V  50 Hz  0.75 kW  IP54', x1 - 165, y1 - 53);
  for (const [qx, qy] of [[x1 - 168, y1 - 82], [x1 - 68, y1 - 82], [x1 - 168, y1 - 48], [x1 - 68, y1 - 48]]) { g.fillStyle = '#7c8388'; circ(g, qx, qy, 1.3); g.fill(); }

  // the tape
  g.save();
  g.translate(390, 452);
  g.rotate(-0.045);
  const tw = 306, th = 62;
  const tape = () => {
    g.beginPath();
    g.moveTo(-tw, -th);
    g.lineTo(tw - 4, -th);
    for (let i = 0; i <= 10; i++) g.lineTo(tw + (i % 2 ? 5 : -3) + R() * 4, -th + (i / 10) * th * 2);
    g.lineTo(-tw + 3, th);
    for (let i = 0; i <= 10; i++) g.lineTo(-tw + (i % 2 ? -5 : 3) - R() * 4, th - (i / 10) * th * 2);
    g.closePath();
  };
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.4)'; g.shadowBlur = 4 * s; g.shadowOffsetY = 2 * s; g.shadowOffsetX = 1 * s;
  g.fillStyle = '#edba00';
  tape();
  g.fill();
  g.restore();
  g.save();
  tape();
  g.clip();
  g.fillStyle = lin(g, 0, -th, 0, th, [[0, '#f5c400'], [0.5, '#edb900'], [1, '#e0ad00']]);
  g.fillRect(-tw - 10, -th, tw * 2 + 20, th * 2);
  g.fillStyle = '#17181a';
  for (const side of [-1, 1])
    for (let k = 0; k < 5; k++) {
      const bx = side * (tw - 6 - k * 34);
      g.beginPath();
      g.moveTo(bx, -th); g.lineTo(bx - side * 17, -th); g.lineTo(bx - side * 17 + th * 1.1, th); g.lineTo(bx + th * 1.1, th);
      g.closePath(); g.fill();
    }
  g.fillStyle = '#edb900';
  g.fillRect(-158, -th, 316, th * 2);
  g.fillStyle = '#17181a';
  g.fillRect(-160, -th, 3, th * 2); g.fillRect(157, -th, 3, th * 2);
  g.font = '92px "Saira Stencil One", "Barlow Condensed", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillText('SWARF', 0, 33);
  // wrinkles, wear, grime
  for (let i = 0; i < 16; i++) {
    const x = -tw + R() * tw * 2, w = 2 + R() * 9;
    g.fillStyle = lin(g, x, 0, x + w, 0, [[0, 'rgba(255,255,255,0)'], [0.5, R() < 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(80,50,0,0.14)'], [1, 'rgba(255,255,255,0)']]);
    g.fillRect(x, -th, w, th * 2);
  }
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(0,0,0,${0.2 + R() * 0.5})`; blotch(g, R, -tw + R() * tw * 2, -th + R() * th * 2, 0.6 + R() * 2.2, 1 + R() * 3, R() * 3); }
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(-tw - 10, -th, tw * 2 + 20, 1.2);
  g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(-tw - 10, th - 1.4, tw * 2 + 20, 1.4);
  g.restore();
  g.restore();
  return c;
}

/** Underside of the open lid, foreshortened, standing just past vertical. */
function paintLidInner(s: number, R: () => number) {
  const w = HOUSE.x1 - HOUSE.x0 + 10, h = 92, [c, g] = mk(w + 20, h + 20, s);
  g.translate(10, 6);
  const body = () => rr(g, 0, 0, w, h, 10);
  shadow(g, s, body, 9, 2, 5, 0.45);
  g.fillStyle = lin(g, 0, 0, 0, h, [[0, '#a8f51c'], [0.06, '#86d400'], [0.5, '#6aad00'], [1, '#4e8400']]);
  body(); g.fill();
  g.save();
  body(); g.clip();
  // stiffening ribs and the gasket
  for (let x = 60; x < w - 40; x += 82) {
    g.fillStyle = 'rgba(0,30,0,0.22)'; rr(g, x, 16, x + 40, h - 22, 6); g.fill();
    g.fillStyle = 'rgba(220,255,140,0.22)'; g.fillRect(x + 4, h - 24, 34, 1.2);
  }
  g.strokeStyle = '#141516'; g.lineWidth = 5;
  rr(g, 9, 8, w - 9, h + 12, 8); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 1;
  rr(g, 8, 7, w - 8, h + 12, 8); g.stroke();
  g.fillStyle = lin(g, 0, h - 26, 0, h, [[0, 'rgba(0,20,0,0)'], [1, 'rgba(0,20,0,0.5)']]);
  g.fillRect(0, h - 26, w, 26);
  chips(g, R, 30, () => [R() * w, 2 + R() * 6], 2);
  g.restore();
  g.strokeStyle = 'rgba(235,255,170,0.8)'; g.lineWidth = 1.4;
  g.beginPath(); g.moveTo(10, 1); g.lineTo(w - 10, 1); g.stroke();
  // hinge barrels along the bottom
  for (const hx of [105, 345, 585]) {
    g.fillStyle = lin(g, 0, h - 7, 0, h + 9, [[0, '#4a4f54'], [0.3, '#e9eced'], [0.6, '#a3a9ae'], [1, '#3b4045']]);
    rr(g, hx - 34, h - 7, hx + 34, h + 9, 3); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.45)';
    for (const k of [-12, 12]) g.fillRect(hx + k - 0.5, h - 7, 1, 16);
  }
  return c;
}

// --------------------------------------------------------------------- wet look
function paintWet(s: number, R: () => number, deep: boolean) {
  const [c, g] = mk(W, H, s);
  // concrete goes dark
  g.fillStyle = 'rgba(38,40,40,0.40)';
  g.fillRect(0, 0, W, H);
  g.save();
  pMat(g); g.clip();
  g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(0,0,0,0.30)';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 500; i++) {
    const x = MAT.x0 + R() * 622, y = MAT.y0 + R() * 268;
    g.fillStyle = `rgba(255,255,255,${0.05 + R() * 0.14})`;
    g.beginPath(); g.ellipse(x, y, 1 + R() * 5, 0.6 + R() * 1.4, R() * 0.6 - 0.3, 0, TAU); g.fill();
  }
  g.restore();
  // paint: darker, more saturated, glossy
  g.save();
  pHouse(g); g.clip();
  g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(18,64,0,0.30)';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 520; i++) {
    const x = HOUSE.x0 + R() * 680, y = HOUSE.y0 + R() * 712, l = 4 + R() * 26;
    g.fillStyle = `rgba(240,255,210,${0.05 + R() * 0.13})`;
    g.beginPath(); g.ellipse(x, y, 0.8 + R() * 2.2, l, (R() - 0.5) * 0.3, 0, TAU); g.fill();
  }
  beads(g, R, 2600, () => [HOUSE.x0 + R() * 680, HOUSE.y0 + R() * 712], 0.5, 1.7, 0.75);
  g.restore();
  // bare steel: beading
  const steel = (path: () => void, n: number, at: () => [number, number], big = 3) => {
    g.save();
    path(); g.clip();
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(14,24,36,0.17)';
    g.fillRect(0, 0, W, H);
    beads(g, R, n, at, 0.7, big, 1);
    g.restore();
  };
  steel(() => pMotor(g), 700, () => [MOTOR.x0 + R() * 212, MOTOR.y0 + R() * 196]);
  steel(() => circ(g, DISC.x, DISC.y, DISC.r), 1100, () => { const a = R() * TAU, r = Math.sqrt(R()) * DISC.r; return [DISC.x + Math.cos(a) * r, DISC.y + Math.sin(a) * r]; });
  steel(() => pGuard(g), 220, () => { const a = GUARD.a0 + R() * (GUARD.a1 - GUARD.a0), r = GUARD.r0 + R() * 63; return [DISC.x + Math.cos(a) * r, DISC.y + Math.sin(a) * r]; });
  steel(() => circ(g, PULLEY.x, PULLEY.y, PULLEY.r), 420, () => { const a = R() * TAU, r = Math.sqrt(R()) * PULLEY.r; return [PULLEY.x + Math.cos(a) * r, PULLEY.y + Math.sin(a) * r]; });
  steel(() => pCarr(g), 420, () => [CARR.x0 + R() * 140, CARR.y0 + R() * 144]);
  steel(() => pRods(g), 260, () => { const t = R() * ROD_LEN, o = (R() < 0.5 ? -1 : 1) * ROD.off + (R() - 0.5) * 8; return [ROD.ax + ROD_U.x * t + ROD_N.x * o, ROD.ay + ROD_U.y * t + ROD_N.y * o]; }, 2);
  for (const r of RAILS) steel(() => { g.beginPath(); g.rect(r.x, RAIL_Y0, r.w, RAIL_Y1 - RAIL_Y0); }, 90, () => [r.x + R() * r.w, RAIL_Y0 + R() * 278], 2);
  steel(() => rr(g, FDRAIN.x - FDRAIN.s, FDRAIN.y - FDRAIN.s, FDRAIN.x + FDRAIN.s, FDRAIN.y + FDRAIN.s, 5), 160, () => [FDRAIN.x + (R() - 0.5) * 96, FDRAIN.y + (R() - 0.5) * 96]);
  void deep;
  return c;
}

function beads(g: Ctx, R: () => number, n: number, at: () => [number, number], rmin: number, rmax: number, a: number) {
  for (let i = 0; i < n; i++) {
    const [x, y] = at(), r = rmin + R() * R() * (rmax - rmin), e = 1 + R() * 0.5;
    g.fillStyle = `rgba(0,0,0,${0.34 * a})`;
    g.beginPath(); g.ellipse(x + r * 0.28, y + r * 0.36, r, r * e, 0, 0, TAU); g.fill();
    g.fillStyle = `rgba(255,255,255,${0.16 * a})`;
    g.beginPath(); g.ellipse(x, y, r, r * e, 0, 0, TAU); g.fill();
    g.fillStyle = `rgba(255,255,255,${0.92 * a})`;
    circ(g, x - r * 0.3, y - r * 0.4 * e, Math.max(0.35, r * 0.3)); g.fill();
  }
}

// --------------------------------------------------------------------------- all
export function paintArt(scale: number, deep: boolean): Art {
  const R = rng(4417);
  const hose = hosePath();
  const [base, g] = mk(W, H, scale);
  paintFloor(g, scale, R);
  paintTape(g, R, 12, -20, 26, H + 40);
  paintTape(g, R, 786, -20, 26, H + 40);
  paintFloorDrain(g, scale, R);
  paintMat(g, scale, R);
  paintHose(g, scale, hose);
  paintHousing(g, scale, R, deep);
  paintDiscBack(g, scale);
  paintMotor(g, scale, R);
  paintPulley(g, scale, R);
  paintRails(g, scale);
  const [upper, ug] = mk(UPPER.w, UPPER.h, scale);
  ug.translate(-UPPER.x, -UPPER.y);
  paintUpper(ug, scale, R, deep);
  return {
    scale, base, upper, hose,
    wet: paintWet(scale, rng(77), deep),
    disc: paintDisc(scale, rng(12)),
    lid: paintLid(scale, rng(31)),
    lidInner: paintLidInner(scale, rng(8)),
    apron: paintApron(scale, rng(5150)),
    tape: paintTapeTile(scale, rng(88)),
  };
}
void WALL;
