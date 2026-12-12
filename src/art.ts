/**
 * Static artwork, painted once into offscreen canvases at device resolution.
 * Everything is drawn from the same geometry the simulation uses.
 */
import {
  BAY, BELT, CARR, DISC, FDRAIN, FLOOR, FRAME, H, HOUSE, MAT, MOTOR, OUTLET, PLATE, POCKETS, PULLEY, RIM, RODS, SHAFT_X,
  STOP, W, WALL, HOSE_END, beltRun,
} from './geom';
import { TAU, rng } from './util';

type Ctx = CanvasRenderingContext2D;
export const GREEN = '#8FE000';
/** parts standing over the pan, and the fittings outside it: drawn over the water */
export const UPPER = { x: 0, y: 140, w: 790, h: 930 };
export const LID = { x: 30, y: 120, w: 720, h: 790 };
/** adjuster knobs down the left wall, back to front */
export const KNOBS = [540, 668, 790, 872];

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
const pMat = (g: Ctx) => rr(g, MAT.x0, MAT.y0, MAT.x1, MAT.y1, MAT.r);

export function hosePath() {
  const seg = [
    [OUTLET.x, 856, OUTLET.x, 940, 470, 968, 404, 1040],
    [404, 1040, 350, 1084, 240, 1112, HOSE_END.x + 2, HOSE_END.y + 6],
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
/** Feed and angle adjusters on the left wall: knurled black knobs, the front two on turned aluminium drums. */
const KNOB_SPEC = [
  { y: KNOBS[0], dl: 8, dr: 12, kl: 24, kr: 16 },
  { y: KNOBS[1], dl: 8, dr: 12, kl: 24, kr: 16 },
  { y: KNOBS[2], dl: 24, dr: 21, kl: 21, kr: 17 },
  { y: KNOBS[3], dl: 18, dr: 15, kl: 21, kr: 16 },
];
function paintKnobs(g: Ctx, s: number) {
  const wx = HOUSE.x0;
  for (const k of KNOB_SPEC) {
    const x1 = wx, x0 = wx - k.dl, kx0 = x0 - k.kl, y = k.y;
    shadow(g, s, () => { g.beginPath(); g.rect(kx0, y - k.kr, x1 - kx0, k.kr * 2); }, 6, 4, 7, 0.55);
    // drum or collar: a cylinder lying along x, so the light runs across it in y
    g.fillStyle = lin(g, 0, y - k.dr, 0, y + k.dr, [[0, '#4d5358'], [0.2, '#f2f4f5'], [0.42, '#bcc2c6'], [0.78, '#737a80'], [1, '#33383c']]);
    rr(g, x0, y - k.dr, x1 + 2, y + k.dr, 2);
    g.fill();
    g.fillStyle = 'rgba(0,0,0,0.22)';
    for (let x = x0 + 3; x < x1 - 1; x += k.dl > 12 ? 4 : 3) g.fillRect(x, y - k.dr, 0.7, k.dr * 2);
    if (k.dl > 12) {
      // engraved scale round the drum
      g.fillStyle = 'rgba(20,24,28,0.75)';
      for (let i = -3; i <= 3; i++) g.fillRect(x0 + 3, y + i * (k.dr / 4.2) - 0.35, i === 0 ? 8 : 4.5, 0.7);
    }
    g.fillStyle = 'rgba(255,255,255,0.45)';
    g.fillRect(x0 + 0.6, y - k.dr + 1, 1, k.dr * 2 - 2);
    // knurled knob
    g.fillStyle = lin(g, 0, y - k.kr, 0, y + k.kr, [[0, '#060606'], [0.24, '#45474a'], [0.42, '#2a2b2d'], [0.78, '#0f0f10'], [1, '#000']]);
    rr(g, kx0, y - k.kr, x0 + 1, y + k.kr, 4);
    g.fill();
    g.save();
    rr(g, kx0, y - k.kr, x0 + 1, y + k.kr, 4);
    g.clip();
    g.lineWidth = 0.9;
    for (let a = -1.45; a <= 1.45; a += 0.16) {
      const ky = y + Math.sin(a) * k.kr, sh = Math.cos(a);
      g.strokeStyle = 'rgba(0,0,0,0.8)';
      g.beginPath(); g.moveTo(kx0 + 2, ky); g.lineTo(x0 - 1, ky); g.stroke();
      g.strokeStyle = `rgba(255,255,255,${0.17 * sh * sh})`;
      g.beginPath(); g.moveTo(kx0 + 2, ky + 0.9); g.lineTo(x0 - 1, ky + 0.9); g.stroke();
    }
    g.fillStyle = lin(g, kx0, 0, kx0 + 6, 0, [[0, 'rgba(0,0,0,0.55)'], [0.5, 'rgba(255,255,255,0.12)'], [1, 'rgba(255,255,255,0)']]);
    g.fillRect(kx0, y - k.kr, 6, k.kr * 2);
    g.restore();
  }
}

/** Two braided air lines and the orange coupler, out through the back of the left wall. */
function paintAirLines(g: Ctx, s: number) {
  const lines: [number[], number, string][] = [
    [[52, 192, 24, 190, 10, 168, -6, 128], 11, 'rgba(150,186,132,0.75)'],
    [[52, 212, 26, 214, 8, 196, -10, 176], 7, 'rgba(120,160,104,0.85)'],
  ];
  for (const [[x0, y0, x1, y1, x2, y2, x3, y3], w, c] of lines) {
    g.save();
    g.lineCap = 'round';
    g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 5 * s; g.shadowOffsetX = 2 * s; g.shadowOffsetY = 4 * s;
    g.strokeStyle = c; g.lineWidth = w;
    g.beginPath(); g.moveTo(x0, y0); g.bezierCurveTo(x1, y1, x2, y2, x3, y3); g.stroke();
    g.restore();
    g.save();
    g.lineCap = 'round';
    g.setLineDash([1.4, 2.2]);
    g.strokeStyle = 'rgba(236,246,230,0.4)'; g.lineWidth = w - 3;
    g.beginPath(); g.moveTo(x0, y0); g.bezierCurveTo(x1, y1, x2, y2, x3, y3); g.stroke();
    g.setLineDash([]);
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(x0, y0 - w * 0.25); g.bezierCurveTo(x1, y1 - w * 0.25, x2 - w * 0.2, y2, x3 - w * 0.2, y3); g.stroke();
    g.restore();
  }
  // quick coupler on the thin line
  g.save();
  g.translate(22, 208);
  g.rotate(-0.55);
  g.fillStyle = 'rgba(0,0,0,0.35)'; rr(g, -8, -4, 10, 8, 2); g.fill();
  g.fillStyle = lin(g, 0, -5, 0, 5, [[0, '#ff9a4a'], [0.45, '#f06a14'], [1, '#a83c00']]);
  rr(g, -9, -5, 9, 5, 2); g.fill();
  g.fillStyle = lin(g, 0, -4, 0, 4, [[0, '#e9ecee'], [1, '#7f868c']]);
  g.fillRect(9, -3.5, 5, 7);
  g.restore();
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
  chips(g, R, 40, () => [CARR.x1 + R() * 110, CARR.y0 + R() * 110], 3);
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
  for (const x of [180, 560, 640]) screw(g, x, HOUSE.y0 + 7, 3, false, R() * 3);
  for (const y of [330, 660]) if (!deep || y < BAY.y0 - 30 || y > BAY.y1 + 10) screw(g, HOUSE.x1 - 7, y, 3, false, R() * 3);
  for (const y of [300, 440]) screw(g, HOUSE.x0 + 7, y, 3, false, R() * 3);
  // scale marks on the rim over each adjuster knob
  g.fillStyle = 'rgba(20,40,0,0.75)';
  for (const y of KNOBS) if (y < PLATE.y0) for (let k = -2; k <= 2; k++) g.fillRect(HOUSE.x0 + 1, y + k * 5 - 0.4, k === 0 ? 7 : 4, 0.9);
  // lid catch: a threaded stud in the back rim and the wire hook that holds the lid open
  {
    const hx = 336, hy = HOUSE.y0 + 7;
    g.fillStyle = 'rgba(0,0,0,0.35)'; circ(g, hx + 1.5, hy + 2.5, 7.5); g.fill();
    g.fillStyle = '#26282b';
    g.beginPath();
    for (let i = 0; i < 6; i++) g.lineTo(hx + Math.cos((i * TAU) / 6) * 7.5, hy + Math.sin((i * TAU) / 6) * 7.5);
    g.fill();
    g.fillStyle = rad(g, hx - 1, hy - 1, 0, 5, [[0, '#9aa0a5'], [1, '#2c3034']]);
    circ(g, hx, hy, 4.4); g.fill();
    g.save();
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 3.4;
    g.beginPath(); g.moveTo(hx + 8, hy + 3); g.lineTo(hx + 26, hy + 4); g.arc(hx + 30, hy + 9, 6, -2.2, 1.6); g.stroke();
    g.strokeStyle = '#c9ced2'; g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(hx + 6, hy); g.lineTo(hx + 24, hy + 1); g.arc(hx + 28, hy + 6, 6, -2.2, 1.6); g.stroke();
    g.restore();
  }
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

/** Closing day: the right side panel is off and the chassis channel behind it shows. */
function paintBay(g: Ctx, s: number, R: () => number) {
  const y0 = BAY.y0, y1 = BAY.y1, xr = HOUSE.x1 + 2;
  g.save();
  g.beginPath();
  g.rect(FLOOR.x1 - 2, y0, xr - FLOOR.x1 + 4, y1 - y0);
  g.clip();
  g.fillStyle = '#9a9b97';
  g.fillRect(BAY.x1, y0, 60, y1 - y0);
  g.fillStyle = lin(g, BAY.x1, 0, FLOOR.x1, 0, [[0, '#4f8600'], [0.5, '#6fb400'], [1, '#7cc600']]);
  g.fillRect(FLOOR.x1 - 2, y0, BAY.x1 - FLOOR.x1 + 2, y1 - y0);
  g.fillStyle = lin(g, 0, y0, 0, y0 + 26, [[0, 'rgba(0,20,0,0.6)'], [1, 'rgba(0,20,0,0)']]);
  g.fillRect(FLOOR.x1, y0, 50, 26);
  g.fillStyle = lin(g, FLOOR.x1 + 14, 0, FLOOR.x1 - 2, 0, [[0, 'rgba(0,20,0,0)'], [1, 'rgba(0,20,0,0.25)']]);
  g.fillRect(FLOOR.x1 - 2, y0, 16, y1 - y0);
  chips(g, R, 30, () => [FLOOR.x1 + R() * 40, y0 + R() * (y1 - y0)], 3);
  // sill of the frame
  g.fillStyle = lin(g, BAY.x1, 0, HOUSE.x1, 0, [[0, '#5f9c00'], [1, '#93e600']]);
  g.fillRect(BAY.x1, y0, HOUSE.x1 - BAY.x1, y1 - y0);
  g.restore();
  // frame posts and the empty panel fixings
  for (const y of [y0 - 22, y1 - 4]) {
    g.fillStyle = lin(g, 0, y, 0, y + 26, [[0, '#a2f214'], [1, '#79c000']]);
    rr(g, FLOOR.x1 + 2, y, HOUSE.x1, y + 26, 3);
    g.fill();
    bevel(g, () => rr(g, FLOOR.x1 + 2, y, HOUSE.x1, y + 26, 3), 1.2, 0.5, 0.4);
    g.fillStyle = '#0c0d0c';
    circ(g, HOUSE.x1 - 12, y + 13, 2.6); g.fill();
    circ(g, HOUSE.x1 - 36, y + 13, 2.6); g.fill();
  }
}

/** The motor sits under a plain green sheet-steel box in the back right corner. */
function paintMotor(g: Ctx, s: number, R: () => number) {
  const { x0, y0, x1, y1, r } = MOTOR;
  shadow(g, s, () => pMotor(g), 14, 6, 10, 0.6);
  // a sliver of the front face, then the top
  g.fillStyle = lin(g, 0, y1 - 10, 0, y1, [[0, '#4f8a00'], [1, '#3b6a00']]);
  rr(g, x0, y0 + 8, x1, y1, r); g.fill();
  const top = () => rr(g, x0, y0, x1, y1 - 7, r);
  g.fillStyle = lin(g, x0, y0, x1, y1, [[0, '#a3f515'], [0.5, '#8fe000'], [1, '#7dc800']]);
  top(); g.fill();
  g.save();
  top(); g.clip();
  g.fillStyle = lin(g, x0, y0, x0 + 160, y1, [[0, 'rgba(255,255,230,0)'], [0.45, 'rgba(255,255,230,0.16)'], [0.56, 'rgba(255,255,230,0.03)'], [1, 'rgba(255,255,230,0)']]);
  g.fillRect(x0, y0, x1 - x0, y1 - y0);
  for (let i = 0; i < 90; i++) {
    const x = x0 + R() * (x1 - x0), y = y0 + R() * (y1 - y0), a = R() * TAU, l = 4 + R() * R() * 40;
    g.strokeStyle = R() < 0.6 ? `rgba(225,255,160,${0.12 + R() * 0.2})` : `rgba(40,80,0,${0.1 + R() * 0.2})`;
    g.lineWidth = 0.7;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  chips(g, R, 40, () => [x0 + R() * (x1 - x0), R() < 0.5 ? y0 + R() * 4 : y1 - 8 - R() * 4], 2.2);
  grain(g, s, 0.05);
  g.restore();
  bevel(g, top, 2, 0.55, 0.4);
  // folded seam of the cover and its fixings
  g.strokeStyle = 'rgba(20,60,0,0.45)'; g.lineWidth = 1;
  rr(g, x0 + 10, y0 + 10, x1 - 10, y1 - 17, 4); g.stroke();
  g.strokeStyle = 'rgba(220,255,140,0.35)';
  rr(g, x0 + 11, y0 + 11, x1 - 9, y1 - 16, 4); g.stroke();
  for (const [x, y] of [[x0 + 18, y0 + 18], [x1 - 18, y0 + 18], [x0 + 18, y1 - 25], [x1 - 18, y1 - 25]]) screw(g, x, y, 3.2, false, R() * 3);
  // rating plate
  const px = x0 + 34, py = y1 - 60;
  g.fillStyle = lin(g, px, py, px + 76, py + 28, [[0, '#d5d8da'], [0.5, '#eef0f1'], [1, '#b5babe']]);
  g.fillRect(px, py, 76, 28);
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.6; g.strokeRect(px, py, 76, 28);
  g.fillStyle = '#2a2d30';
  g.font = '600 5.2px "Barlow Condensed", sans-serif';
  g.textAlign = 'left';
  ['MOTOR 3~  IP54  0.75 kW', '230/400 V  50 Hz  2.9 A', '2800 min⁻¹   S1'].forEach((t, i) => g.fillText(t, px + 4, py + 8 + i * 7.6));
  // cable gland on the left face
  const gx = x0 + 2, gy = y1 - 30;
  g.fillStyle = '#2b2d30';
  g.beginPath();
  for (let i = 0; i < 6; i++) g.lineTo(gx + Math.cos((i * TAU) / 6) * 8, gy + Math.sin((i * TAU) / 6) * 8);
  g.fill();
  g.fillStyle = rad(g, gx - 2, gy - 2, 0, 6, [[0, '#5a5d61'], [1, '#17181a']]);
  circ(g, gx, gy, 5); g.fill();
}

/** Grey motor leads from the gland down under the web. */
function paintCables(g: Ctx, s: number) {
  const gy = MOTOR.y1 - 30;
  const paths: number[][] = [
    [MOTOR.x0 + 2, gy - 2, 410, gy + 10, 470, 380, 462, 486],
    [MOTOR.x0 + 2, gy + 2, 418, gy + 30, 500, 400, 492, 486],
  ];
  g.save();
  g.lineCap = 'round';
  for (const [a, b, c, d, e, f, h2, i2] of paths) {
    g.save();
    g.shadowColor = 'rgba(0,30,0,0.5)'; g.shadowBlur = 4 * s; g.shadowOffsetX = 2 * s; g.shadowOffsetY = 3 * s;
    g.strokeStyle = '#7d8286'; g.lineWidth = 5.5;
    g.beginPath(); g.moveTo(a, b); g.bezierCurveTo(c, d, e, f, h2, i2); g.stroke();
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1.3;
    g.beginPath(); g.moveTo(a - 1, b - 1.6); g.bezierCurveTo(c - 1, d - 1.6, e - 1.4, f - 1, h2 - 1.6, i2); g.stroke();
  }
  g.restore();
}

function paintPulley(g: Ctx, s: number, R: () => number) {
  const { x, y, r } = PULLEY;
  // cast arm under the pulley, running forward to the shelf it pivots on
  const arm = () => {
    g.beginPath();
    g.moveTo(x - 24, y + 8);
    g.quadraticCurveTo(x - 10, y + 52, 252, 352);
    g.lineTo(290, 366);
    g.quadraticCurveTo(300, 344, 286, 330);
    g.lineTo(x + 30, y - 6);
    g.closePath();
  };
  shadow(g, s, arm, 8, 4, 6, 0.55);
  g.fillStyle = lin(g, x, y, 290, 366, [[0, '#4a4d50'], [0.5, '#3a3d40'], [1, '#2c2e31']]);
  arm(); g.fill();
  g.save(); arm(); g.clip();
  for (let i = 0; i < 260; i++) { g.fillStyle = R() < 0.5 ? `rgba(255,255,255,${R() * 0.08})` : `rgba(0,0,0,${R() * 0.18})`; circ(g, x - 30 + R() * 140, y - 20 + R() * 120, 0.5 + R()); g.fill(); }
  g.restore();
  bevel(g, arm, 1.4, 0.3, 0.5);
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.font = '700 7px "Barlow Condensed", sans-serif';
  g.textAlign = 'center';
  g.save(); g.translate(264, 344); g.rotate(0.5); g.fillText('B28', 0, 2); g.restore();
  screw(g, 276, 352, 4.4, true, 0.4);

  // the ribs show down the near side, where the pulley leans toward the operator
  shadow(g, s, () => circ(g, x - 6, y + 7, r), 12, 5, 8, 0.55);
  for (let k = 6; k >= 1; k--) {
    const ox = -k * 1.25, oy = k * 1.35;
    g.fillStyle = k % 2 ? '#2a2d30' : '#9aa0a5';
    circ(g, x + ox, y + oy, r - 0.5); g.fill();
    if (k % 2 === 0) { g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 0.8; g.beginPath(); g.arc(x + ox, y + oy, r - 1, 1.7, 3.6); g.stroke(); }
  }
  // turned aluminium face
  const cg = g.createConicGradient(0.5, x, y);
  for (const [o, c] of [[0, '#c3c8cc'], [0.12, '#eef0f1'], [0.26, '#a9afb4'], [0.42, '#8b9197'], [0.6, '#dfe2e4'], [0.76, '#a2a8ad'], [0.9, '#878d93'], [1, '#c3c8cc']] as [number, string][]) cg.addColorStop(o, c);
  g.fillStyle = cg;
  circ(g, x, y, r); g.fill();
  g.save(); circ(g, x, y, r); g.clip();
  g.lineWidth = 0.5;
  for (let i = 0; i < 180; i++) {
    const rr2 = 30 + R() * (r - 30), a = R() * TAU;
    g.strokeStyle = R() < 0.5 ? `rgba(255,255,255,${R() * 0.25})` : `rgba(10,14,18,${R() * 0.22})`;
    g.beginPath(); g.arc(x, y, rr2, a, a + 0.4 + R() * 1.6); g.stroke();
  }
  g.restore();
  g.strokeStyle = 'rgba(40,44,48,0.55)'; g.lineWidth = 1.4; circ(g, x, y, r - 1); g.stroke();
  g.strokeStyle = 'rgba(30,34,38,0.4)'; g.lineWidth = 1; circ(g, x, y, r - 9); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.arc(x, y, r - 8, 3.3, 4.9); g.stroke();
  // black hub insert, washer and nut
  g.fillStyle = 'rgba(0,0,0,0.4)'; circ(g, x + 1.5, y + 2.5, 31); g.fill();
  g.fillStyle = rad(g, x - 6, y - 8, 2, 32, [[0, '#3c3f42'], [0.7, '#1d1f21'], [1, '#121314']]);
  circ(g, x, y, 30); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 1.2; circ(g, x, y, 22); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1; circ(g, x, y, 23.2); g.stroke();
  g.fillStyle = rad(g, x - 2, y - 3, 1, 14, [[0, '#eef0f1'], [1, '#80878c']]);
  circ(g, x, y, 12.5); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 0.8; circ(g, x, y, 12.5); g.stroke();
  g.fillStyle = lin(g, x - 8, y - 8, x + 8, y + 8, [[0, '#f1f3f4'], [0.5, '#a3a9ae'], [1, '#5f666b']]);
  g.beginPath();
  for (let i = 0; i < 6; i++) g.lineTo(x + Math.cos((i * TAU) / 6 + 0.3) * 8.4, y + Math.sin((i * TAU) / 6 + 0.3) * 8.4);
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 0.7; g.stroke();
  g.fillStyle = rad(g, x - 1, y - 1, 0, 4, [[0, '#d8dbdd'], [1, '#6a7176']]);
  circ(g, x, y, 3.6); g.fill();
  // tension spring hooked to the back wall
  const sx0 = x - 36, sy0 = y - 44, sx1 = HOUSE.x0 + RIM + 30, sy1 = HOUSE.y0 + RIM + 4;
  g.save();
  g.lineCap = 'round';
  const n = 11, dx = (sx1 - sx0) / n, dy = (sy1 - sy0) / n, l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l;
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2.4;
  g.beginPath(); g.moveTo(sx0 + 3, sy0 + 5); g.lineTo(sx1 + 3, sy1 + 5); g.stroke();
  for (let i = 0; i < n; i++) {
    const cx = sx0 + dx * (i + 0.5), cy = sy0 + dy * (i + 0.5);
    g.strokeStyle = '#6d7378'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx + nx * 5 - dx * 0.3, cy + ny * 5 - dy * 0.3); g.lineTo(cx - nx * 5 + dx * 0.3, cy - ny * 5 + dy * 0.3); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(cx + nx * 4 - dx * 0.3, cy + ny * 4 - dy * 0.3); g.lineTo(cx - nx * 2 + dx * 0.1, cy - ny * 2 + dy * 0.1); g.stroke();
  }
  g.restore();
}

// ------------------------------------------------------------------ upper parts
/** A round rod from (ax, ay) to (bx, by), lit across its width. */
function rod(g: Ctx, ax: number, ay: number, bx: number, by: number, r: number, stops = ROD_STOPS) {
  const len = Math.hypot(bx - ax, by - ay);
  g.save();
  g.translate(ax, ay);
  g.rotate(Math.atan2(by - ay, bx - ax));
  g.fillStyle = lin(g, 0, -r, 0, r, stops);
  rr(g, 0, -r, len, r, r * 0.6);
  g.fill();
  g.restore();
}
const pRod = (g: Ctx, s: { ax: number; ay: number; bx: number; by: number; r: number }) => {
  const len = Math.hypot(s.bx - s.ax, s.by - s.ay), ux = (s.bx - s.ax) / len, uy = (s.by - s.ay) / len;
  g.beginPath();
  g.moveTo(s.ax - uy * s.r, s.ay + ux * s.r);
  g.lineTo(s.bx - uy * s.r, s.by + ux * s.r);
  g.lineTo(s.bx + uy * s.r, s.by - ux * s.r);
  g.lineTo(s.ax + uy * s.r, s.ay - ux * s.r);
  g.closePath();
};

/** Hammered stainless: the diamond-dimpled sheet of the table and the clamp upright. */
function dimpled(g: Ctx, x0: number, y0: number, x1: number, y1: number, step = 7) {
  g.fillStyle = lin(g, x0, y0, x1, y1, [[0, '#d8dcdf'], [0.3, '#b7bdc2'], [0.55, '#d2d6d9'], [1, '#9aa1a7']]);
  g.fillRect(x0, y0, x1 - x0, y1 - y0);
  for (let y = y0 + step * 0.5, row = 0; y < y1 + step; y += step * 0.62, row++)
    for (let x = x0 + (row % 2 ? step / 2 : 0); x < x1 + step; x += step) {
      g.fillStyle = 'rgba(40,48,56,0.24)';
      g.beginPath(); g.ellipse(x + 0.6, y + 0.5, step * 0.38, step * 0.2, 0, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.42)';
      g.beginPath(); g.ellipse(x - 0.5, y - 0.6, step * 0.3, step * 0.13, 0, 0, TAU); g.fill();
    }
}

const pPlate = (g: Ctx) => {
  const { x0, y0, x1, y1 } = PLATE, r = HOUSE.r;
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y0);
  g.lineTo(x1, y1 - r);
  g.arcTo(x1, y1, x1 - r, y1, r);
  g.lineTo(x0 + r, y1);
  g.arcTo(x0, y1, x0, y1 - r, r);
  g.closePath();
};

function paintFrame(g: Ctx, s: number, R: () => number) {
  // the C-frame bar, the web across to the right wall, and the shelf the pulley arm bolts to
  for (const f of FRAME) shadow(g, s, () => rr(g, f.x0, f.y0, f.x1, f.y1, 3), 9, 5, 8, 0.5);
  for (const f of FRAME) {
    const p = () => rr(g, f.x0, f.y0, f.x1, f.y1, 3);
    g.fillStyle = lin(g, f.x0, f.y0, f.x1, f.y1, [[0, '#a6f51c'], [0.5, '#93e400'], [1, '#7cc400']]);
    p(); g.fill();
    g.save(); p(); g.clip();
    chips(g, R, Math.round(((f.x1 - f.x0) * (f.y1 - f.y0)) / 900), () => [f.x0 + R() * (f.x1 - f.x0), f.y0 + R() * (f.y1 - f.y0)], 2);
    grain(g, s, 0.05);
    g.restore();
    bevel(g, p, 1.8, 0.6, 0.45);
  }
  // the web's front face, and the arch cut through it under the top flange
  const w = FRAME[1];
  g.fillStyle = lin(g, 0, w.y1, 0, w.y1 + 9, [[0, '#4c8400'], [1, '#3c6a00']]);
  g.fillRect(w.x0, w.y1 - 1, w.x1 - w.x0, 9);
  g.fillStyle = '#10180a';
  g.beginPath();
  g.moveTo(444, w.y1 + 8); g.lineTo(444, w.y1 + 4); g.quadraticCurveTo(505, w.y1 - 1, 566, w.y1 + 4); g.lineTo(566, w.y1 + 8);
  g.fill();
  // channel line down the bar
  const b = FRAME[0];
  g.strokeStyle = 'rgba(20,60,0,0.4)'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(b.x0 + 8, b.y0 + 6); g.lineTo(b.x0 + 8, b.y1 - 6); g.moveTo(b.x1 - 8, b.y0 + 6); g.lineTo(b.x1 - 8, b.y1 - 6); g.stroke();
  g.strokeStyle = 'rgba(220,255,140,0.3)';
  g.beginPath(); g.moveTo(b.x0 + 9.2, b.y0 + 6); g.lineTo(b.x0 + 9.2, b.y1 - 6); g.stroke();
  // nuts on the shelf
  const sh = FRAME[2];
  for (const [x, y] of [[sh.x0 + 62, sh.y0 + 14], [sh.x0 + 62, sh.y1 - 14], [sh.x1 - 20, sh.y0 + 14], [sh.x1 - 20, sh.y1 - 14]]) screw(g, x, y, 4.6, true, R() * 3);
  for (const y of [b.y0 + 40, b.y1 - 30]) screw(g, (b.x0 + b.x1) / 2, y, 3.6, true, R() * 3);
  // the air fitting: hex body in the bar, elbow turned toward the back
  const ex = b.x0 - 2, ey = 300;
  shadow(g, s, () => rr(g, ex - 30, ey - 8, ex, ey + 8, 3), 5, 3, 5, 0.5);
  g.fillStyle = lin(g, 0, ey - 8, 0, ey + 8, [[0, '#7c7a6a'], [0.3, '#f2eed6'], [0.6, '#c9c29c'], [1, '#6f6a52']]);
  g.fillRect(ex - 12, ey - 8, 12, 16);
  rod(g, ex - 12, ey, ex - 28, ey, 5.5, [[0, '#5d5a48'], [0.3, '#ebe6c8'], [0.55, '#c4bc94'], [1, '#5a5644']]);
  g.fillStyle = rad(g, ex - 30, ey - 2, 1, 8, [[0, '#f4f0da'], [1, '#8a8466']]);
  circ(g, ex - 30, ey, 6.5); g.fill();
  rod(g, ex - 30, ey, ex - 38, ey - 20, 4.5, [[0, '#5d5a48'], [0.3, '#ebe6c8'], [0.55, '#c4bc94'], [1, '#5a5644']]);
  g.fillStyle = '#2b2d30'; circ(g, ex - 38, ey - 21, 3.5); g.fill();
}

function paintClamp(g: Ctx, s: number, R: () => number) {
  const { x0, y0, x1, y1 } = CARR, ux = x1 - 30;
  shadow(g, s, () => rr(g, x0, y0, x1, y1, 5), 10, 5, 8, 0.55);
  // turned block
  const blk = () => rr(g, x0, y0 + 8, ux, y1, 5);
  g.fillStyle = lin(g, x0, y0, ux, y1, [[0, '#e6e9eb'], [0.35, '#b9bfc4'], [0.6, '#d0d4d7'], [1, '#939aa0']]);
  blk(); g.fill();
  g.save(); blk(); g.clip();
  brushed(g, R, x0, y0, ux, y1, false, 500, 0.24);
  // milled step: the jaw on the left stands proud
  g.fillStyle = 'rgba(0,0,0,0.12)';
  g.fillRect(x0 + 46, y0, ux - x0, y1 - y0);
  g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(x0 + 45, y0, 1, y1 - y0);
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x0 + 46, y0, 1.4, y1 - y0);
  g.restore();
  bevel(g, blk, 2, 0.9, 0.45);
  screw(g, x0 + 22, y0 + 30, 6, true, 0.3);
  screw(g, x0 + 22, y1 - 22, 6, true, 1.1);
  // bore with its black seal, the chrome shaft showing through
  const bx = SHAFT_X, by = y0 + 62;
  g.fillStyle = 'rgba(0,0,0,0.4)'; circ(g, bx + 1, by + 2, 22); g.fill();
  g.fillStyle = rad(g, bx - 5, by - 6, 2, 22, [[0, '#2c2e31'], [1, '#0b0c0d']]);
  circ(g, bx, by, 20); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1.4; g.beginPath(); g.arc(bx, by, 17, 3.4, 5.2); g.stroke();
  g.fillStyle = '#060707'; circ(g, bx, by, 13); g.fill();
  g.save(); circ(g, bx, by, 12.4); g.clip();
  g.fillStyle = lin(g, bx - 7, 0, bx + 7, 0, ROD_STOPS);
  g.fillRect(bx - 7, by - 14, 14, 28);
  g.fillStyle = lin(g, 0, by - 13, 0, by + 13, [[0, 'rgba(0,0,0,0.7)'], [0.4, 'rgba(0,0,0,0)'], [0.6, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.6)']]);
  g.fillRect(bx - 13, by - 13, 26, 26);
  g.restore();
  // dimpled upright the block hangs from
  const up = () => rr(g, ux, y0 - 16, x1, y1 + 1, 3);
  g.save(); up(); g.clip(); dimpled(g, ux, y0 - 16, x1, y1 + 1, 6); g.restore();
  bevel(g, up, 1.4, 0.85, 0.45);
  for (const y of [y0 - 4, y1 - 12]) screw(g, ux + 15, y, 3, false, R() * 3);
}

/** The table across the front, cut round the wheel, which stands over it. */
function paintTable(g: Ctx, s: number, R: () => number) {
  shadow(g, s, () => pPlate(g), 8, 0, -3, 0.45);
  g.save(); pPlate(g); g.clip();
  dimpled(g, PLATE.x0, PLATE.y0, PLATE.x1, PLATE.y1, 7);
  grain(g, s, 0.05);
  // rolled front edge
  g.fillStyle = lin(g, 0, PLATE.y1 - 10, 0, PLATE.y1, [[0, 'rgba(255,255,255,0)'], [0.5, 'rgba(255,255,255,0.35)'], [1, 'rgba(0,0,0,0.45)']]);
  g.fillRect(PLATE.x0, PLATE.y1 - 10, PLATE.x1 - PLATE.x0, 10);
  // the wheel's shadow on the sheet
  g.fillStyle = rad(g, DISC.x + 4, DISC.y + 6, DISC.r - 4, DISC.r + 16, [[0, 'rgba(0,0,0,0.55)'], [1, 'rgba(0,0,0,0)']]);
  g.fillRect(DISC.x - DISC.r - 20, PLATE.y0, DISC.r * 2 + 40, PLATE.y1 - PLATE.y0);
  g.restore();
  bevel(g, () => pPlate(g), 1.6, 0.9, 0.5);
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(PLATE.x0 + 2, PLATE.y0 - 1, PLATE.x1 - PLATE.x0 - 4, 1.4);
  for (const x of [PLATE.x0 + 16, PLATE.x1 - 16]) screw(g, x, PLATE.y0 + 30, 3.2, false, R() * 3);
  // belt guides either side of where the belt crosses the table
  for (const sgn of [-1, 1]) {
    const gx = DISC.x + sgn * (Math.sqrt(DISC.r * DISC.r - (PLATE.y0 + 8 - DISC.y) ** 2) + 10), gy = PLATE.y0 + 4;
    g.save(); g.translate(gx, gy);
    g.fillStyle = 'rgba(0,0,0,0.35)'; rr(g, -9, -1, 11, 17, 2); g.fill();
    g.fillStyle = lin(g, -10, 0, 10, 0, STEEL); rr(g, -10, -3, 10, 15, 2); g.fill();
    bevel(g, () => rr(g, -10, -3, 10, 15, 2), 1, 0.8, 0.45);
    g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(-10, -3, 20, 3);
    screw(g, 0, 8, 2.6, true, 0.5);
    g.restore();
  }
}

/** The ski guide wedge bolted to the right end of the table. */
function paintWedge(g: Ctx, s: number) {
  const p = () => { g.beginPath(); g.moveTo(HOUSE.x1 - 4, 798); g.lineTo(HOUSE.x1 + 32, 812); g.lineTo(HOUSE.x1 + 14, 888); g.lineTo(HOUSE.x1 - 4, 872); g.closePath(); };
  shadow(g, s, p, 7, 4, 7, 0.55);
  g.fillStyle = lin(g, HOUSE.x1, 800, HOUSE.x1 + 30, 880, [[0, '#3a3c3f'], [0.4, '#1c1d1f'], [1, '#0d0e0f']]);
  p(); g.fill();
  bevel(g, p, 1.3, 0.25, 0.5);
  screw(g, HOUSE.x1 + 6, 820, 2.6, true, 0.2);
  screw(g, HOUSE.x1 + 4, 858, 2.6, true, 1);
}

/** Out front: the shaft through the table to the crank bar, the support roller and the grab handle. */
function paintCrank(g: Ctx, s: number, R: () => number) {
  const bx0 = SHAFT_X - 20, bx1 = 552, by0 = 982, by1 = 1008, rx = 505;
  const shapes = () => {
    g.beginPath();
    g.rect(SHAFT_X - 7, PLATE.y1 - 4, 14, by0 - PLATE.y1 + 4);
    g.roundRect(rx - 30, PLATE.y1 + 2, 60, by0 - PLATE.y1, 10);
    g.roundRect(bx0, by0, bx1 - bx0, by1 - by0, 6);
    g.roundRect(rx - 19, by1, 38, 34, 4);
  };
  shadow(g, s, shapes, 9, 6, 11, 0.55);
  // grab handle: black rubber U under the bar
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  const hp = () => { g.beginPath(); g.moveTo(268, by1 - 6); g.bezierCurveTo(268, 1060, 446, 1060, 446, by1 - 6); };
  g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 7 * s; g.shadowOffsetX = 4 * s; g.shadowOffsetY = 8 * s;
  g.strokeStyle = '#141516'; g.lineWidth = 13; hp(); g.stroke();
  g.restore();
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(255,255,255,0.16)'; g.lineWidth = 2.6;
  g.beginPath(); g.moveTo(264, by1); g.bezierCurveTo(264, 1056, 442, 1054, 442, by1); g.stroke();
  g.restore();
  // shaft
  rod(g, SHAFT_X, PLATE.y1 - 6, SHAFT_X, by0 + 6, 7);
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(SHAFT_X - 7, PLATE.y1 - 6, 14, 4);
  // support roller: a dark rubber cylinder along the line of the ski
  const rp = () => rr(g, rx - 30, PLATE.y1 + 2, rx + 30, by0 + 2, 9);
  g.fillStyle = lin(g, rx - 30, 0, rx + 30, 0, [[0, '#1a1b1d'], [0.2, '#55595d'], [0.38, '#6b7075'], [0.62, '#3e4246'], [1, '#141517']]);
  rp(); g.fill();
  g.save(); rp(); g.clip();
  for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(200,200,195,${R() * 0.12})`; g.fillRect(rx - 28 + R() * 56, PLATE.y1 + R() * 120, 0.8, 2 + R() * 6); }
  g.fillStyle = lin(g, 0, PLATE.y1 + 2, 0, PLATE.y1 + 16, [[0, 'rgba(0,0,0,0.55)'], [1, 'rgba(0,0,0,0)']]);
  g.fillRect(rx - 30, PLATE.y1 + 2, 60, 14);
  g.restore();
  // crank bar
  const bar = () => rr(g, bx0, by0, bx1, by1, 6);
  g.fillStyle = lin(g, 0, by0, 0, by1, [[0, '#f2f4f5'], [0.3, '#c9ced2'], [0.7, '#a3a9ae'], [1, '#6f767b']]);
  bar(); g.fill();
  g.save(); bar(); g.clip(); brushed(g, R, bx0, by0, bx1, by1, false, 260, 0.28); g.restore();
  bevel(g, bar, 1.6, 0.9, 0.45);
  screw(g, SHAFT_X, (by0 + by1) / 2, 6, true, 0.2);
  screw(g, rx, (by0 + by1) / 2, 6, true, 0.9);
  // turned end of the roller axle
  const cap = () => rr(g, rx - 19, by1, rx + 19, by1 + 34, 4);
  g.fillStyle = lin(g, rx - 19, 0, rx + 19, 0, [[0, '#6e624a'], [0.25, '#e8dcbc'], [0.5, '#c8b890'], [1, '#625640']]);
  cap(); g.fill();
  g.fillStyle = 'rgba(0,0,0,0.25)';
  for (const y of [by1 + 10, by1 + 22]) g.fillRect(rx - 19, y, 38, 1);
}

function paintUpper(g: Ctx, s: number, R: () => number) {
  paintKnobs(g, s);
  paintCrank(g, s, R);
  paintWedge(g, s);
  paintTable(g, s, R);
  paintFrame(g, s, R);
  // rods: shaft spring behind the clamp, the tension lever
  for (const r of RODS) shadow(g, s, () => pRod(g, r), 5, 4, 7, 0.45);
  const sp = RODS[0];
  rod(g, sp.ax, sp.ay, sp.bx, sp.by + 4, 4.2);
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.6;
  for (let y = sp.ay + 3; y < sp.by; y += 2.2) { g.beginPath(); g.moveTo(sp.ax - 4, y); g.lineTo(sp.ax + 4, y + 1); g.stroke(); }
  g.lineCap = 'round';
  for (let y = sp.ay + 26; y < sp.by - 2; y += 5.4) {
    g.strokeStyle = '#2b2f33'; g.lineWidth = 2.6;
    g.beginPath(); g.moveTo(sp.ax - 8, y + 1.6); g.lineTo(sp.ax + 8, y - 1.6); g.stroke();
    g.strokeStyle = '#c3c8cc'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(sp.ax - 7.4, y + 1.1); g.lineTo(sp.ax + 7.4, y - 1.9); g.stroke();
  }
  g.fillStyle = lin(g, sp.ax - 11, 0, sp.ax + 11, 0, STEEL);
  rr(g, sp.ax - 11, sp.ay + 20, sp.ax + 11, sp.ay + 25, 1.5); g.fill();
  const lv = RODS[1];
  rod(g, lv.ax, lv.ay, lv.bx, lv.by, lv.r);
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.save(); g.translate(lv.bx, lv.by); g.rotate(Math.atan2(lv.by - lv.ay, lv.bx - lv.ax));
  for (let k = -14; k < -2; k += 2.4) g.fillRect(k, -lv.r, 1, lv.r * 2);
  g.restore();
  // black stop the shaft spring seats against
  const st = () => rr(g, STOP.x0, STOP.y0, STOP.x1, STOP.y1, 6);
  shadow(g, s, st, 7, 4, 6, 0.5);
  g.fillStyle = lin(g, 0, STOP.y0, 0, STOP.y1, [[0, '#3b3d40'], [0.35, '#1d1e20'], [1, '#0b0c0d']]);
  st(); g.fill();
  bevel(g, st, 1.2, 0.22, 0.5);
  g.fillStyle = lin(g, 0, STOP.y0 - 4, 0, STOP.y1 + 4, [[0, '#454749'], [1, '#121314']]);
  rr(g, SHAFT_X - 18, STOP.y0 - 4, SHAFT_X + 18, STOP.y1 + 4, 7); g.fill();
  bevel(g, () => rr(g, SHAFT_X - 18, STOP.y0 - 4, SHAFT_X + 18, STOP.y1 + 4, 7), 1, 0.25, 0.5);
  for (const x of [STOP.x0 + 30, STOP.x0 + 80]) screw(g, x, (STOP.y0 + STOP.y1) / 2, 3.4, true, R() * 3);
  paintClamp(g, s, R);
  // the wheel stands over the table and the web: nothing drawn here may cover it
  g.save();
  g.globalCompositeOperation = 'destination-out';
  circ(g, DISC.x, DISC.y, DISC.r + 0.5); g.fill();
  g.restore();
}

/**
 * The abrasive belt, drawn every frame so its print runs with the wheel when it is jogged.
 * `turn` is the wheel's angle in radians.
 */
export function paintBelt(g: Ctx, turn: number) {
  const s = turn * BELT.r1;
  const runs = [0, 1].map((i) => {
    const p = beltRun(i, 0), q = beltRun(i, 1), l = Math.hypot(q.x - p.x, q.y - p.y);
    return { p, q, l, ux: (q.x - p.x) / l, uy: (q.y - p.y) / l, wp: i ? 9 : 15, wq: 5 };
  });
  const band = (r: (typeof runs)[0], ox = 0, oy = 0) => {
    const nx = -r.uy, ny = r.ux;
    g.beginPath();
    g.moveTo(r.p.x + nx * r.wp * 0.5 + ox, r.p.y + ny * r.wp * 0.5 + oy);
    g.lineTo(r.q.x + nx * r.wq * 0.5 + ox, r.q.y + ny * r.wq * 0.5 + oy);
    g.lineTo(r.q.x - nx * r.wq * 0.5 + ox, r.q.y - ny * r.wq * 0.5 + oy);
    g.lineTo(r.p.x - nx * r.wp * 0.5 + ox, r.p.y - ny * r.wp * 0.5 + oy);
    g.closePath();
  };
  const wrapW = (o = 0) => { g.beginPath(); g.arc(DISC.x, DISC.y, BELT.r1 + o, BELT.a0, BELT.a1); };
  const wrapP = (o = 0) => { g.beginPath(); g.arc(PULLEY.x, PULLEY.y, BELT.r2 + o, BELT.a1, BELT.a0 + TAU); };
  // abrasive grit: fine broken threads of light and dark running with the belt
  const GRIT = [[1.1, 2.6, 0.7, 3.4, 1.6, 2.2], [0.8, 3.1, 1.4, 1.9, 0.6, 4.2], [1.5, 2.2, 0.9, 3.6]];
  const grit = (path: (o: number) => void, w: number, off: number) => {
    g.lineWidth = 0.9;
    for (let k = 0, n = Math.max(2, Math.round(w / 1.8)); k < n; k++) {
      const o = (k / (n - 1) - 0.5) * (w - 2);
      g.setLineDash(GRIT[k % 3]);
      g.lineDashOffset = off + k * 1.7;
      g.strokeStyle = k % 2 ? 'rgba(190,215,255,0.5)' : 'rgba(8,26,72,0.45)';
      path(o); g.stroke();
      g.lineDashOffset = off * 1.3 + k * 2.9 + 1;
      g.strokeStyle = k % 2 ? 'rgba(8,26,72,0.4)' : 'rgba(200,222,255,0.38)';
      path(o); g.stroke();
    }
    g.setLineDash([]);
  };
  g.save();
  // the runs stand well above the pan: their shadows fall a way off
  g.fillStyle = 'rgba(0,20,0,0.16)';
  for (const r of runs) { band(r, 6, 10); g.fill(); band(r, 4, 7); g.fill(); }
  g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 3;
  g.beginPath(); g.arc(DISC.x + 1.5, DISC.y + 2.5, DISC.r + 1, BELT.a0, BELT.a1); g.stroke();
  // wrap round the tyre and the pulley
  g.lineCap = 'butt';
  g.strokeStyle = '#1c4596'; g.lineWidth = BELT.w; wrapW(); g.stroke();
  g.strokeStyle = '#2f68cc'; g.lineWidth = BELT.w - 2.6; wrapW(); g.stroke();
  grit(wrapW, BELT.w - 1, -s);
  // round the pulley the belt twists from the front run's width to the back run's
  {
    const a0 = BELT.a1, a1 = BELT.a0 + TAU, w0 = runs[1].wp, w1 = runs[0].wp, n = 40;
    const at = (k: number, side: number) => {
      const f = k / n, a = a0 + (a1 - a0) * f, w = w0 + (w1 - w0) * f * f * (3 - 2 * f);
      const r = BELT.r2 + side * w * 0.5;
      return [PULLEY.x + Math.cos(a) * r, PULLEY.y + Math.sin(a) * r];
    };
    g.beginPath();
    for (let k = 0; k <= n; k++) g.lineTo(...(at(k, 1) as [number, number]));
    for (let k = n; k >= 0; k--) g.lineTo(...(at(k, -1) as [number, number]));
    g.closePath();
    g.fillStyle = '#2f68cc'; g.fill();
    g.save(); g.clip();
    grit(wrapP, (w0 + w1) / 2, -s);
    g.restore();
    g.strokeStyle = '#1c4596'; g.lineWidth = 1.3;
    for (const side of [1, -1]) { g.beginPath(); for (let k = 0; k <= n; k++) g.lineTo(...(at(k, side) as [number, number])); g.stroke(); }
  }
  g.strokeStyle = 'rgba(220,235,255,0.55)'; g.lineWidth = 0.9;
  g.beginPath(); g.arc(DISC.x, DISC.y, BELT.r1 + BELT.w / 2 - 0.6, BELT.a0, BELT.a1); g.stroke();
  // the straight runs: twisted, so the face shows where they leave the pulley and the edge where they meet the wheel
  for (const [i, r] of runs.entries()) {
    const nx = -r.uy, ny = r.ux;
    g.fillStyle = lin(g, r.p.x, r.p.y, r.q.x, r.q.y, [[0, '#3a74d8'], [0.55, '#2c62c6'], [1, '#1d4aa0']]);
    band(r); g.fill();
    g.save(); band(r); g.clip();
    grit((o) => {
      const f = o / (r.wp - 1);
      g.beginPath(); g.moveTo(r.p.x + nx * f * r.wp, r.p.y + ny * f * r.wp); g.lineTo(r.q.x + nx * f * r.wq, r.q.y + ny * f * r.wq);
    }, r.wp, i ? s : -s);
    // edge light along the twist
    g.strokeStyle = 'rgba(210,228,255,0.6)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(r.p.x + nx * (r.wp * 0.5 - 0.8), r.p.y + ny * (r.wp * 0.5 - 0.8)); g.lineTo(r.q.x + nx * (r.wq * 0.5 - 0.6), r.q.y + ny * (r.wq * 0.5 - 0.6)); g.stroke();
    if (i === 0) {
      // printed backing: grit and maker, running with the belt
      g.translate(r.p.x, r.p.y);
      g.rotate(Math.atan2(r.uy, r.ux));
      g.fillStyle = 'rgba(235,242,255,0.85)';
      g.font = '700 7px "Barlow Condensed", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const off = ((s % 120) + 120) % 120;
      for (let d = off - 120; d < r.l * 0.62; d += 120) {
        if (d < 14) continue;
        g.globalAlpha = Math.max(0, 1 - d / (r.l * 0.62));
        g.fillText('P100', d, 0.5);
        g.fillText('ZR', d + 34, 0.5);
      }
      g.globalAlpha = 1;
    }
    g.restore();
    g.strokeStyle = 'rgba(8,24,70,0.7)'; g.lineWidth = 0.8;
    for (const sd of [1, -1]) { g.beginPath(); g.moveTo(r.p.x + nx * sd * r.wp * 0.5, r.p.y + ny * sd * r.wp * 0.5); g.lineTo(r.q.x + nx * sd * r.wq * 0.5, r.q.y + ny * sd * r.wq * 0.5); g.stroke(); }
  }
  g.restore();
}

// -------------------------------------------------------------------------- disc
function paintDiscBack(g: Ctx, s: number, R: () => number) {
  // what the holes look down on: the blue drive housing under the wheel, in its shadow
  shadow(g, s, () => circ(g, DISC.x, DISC.y, DISC.r), 12, 5, 8, 0.6);
  g.fillStyle = rad(g, DISC.x - 24, DISC.y - 30, 8, DISC.r, [[0, '#3a6aa6'], [0.45, '#2c5a94'], [0.8, '#1c3f6c'], [1, '#11294a']]);
  circ(g, DISC.x, DISC.y, DISC.r - 1);
  g.fill();
  // worn paint: scuffs and a few chips down to dark primer
  g.lineCap = 'round';
  for (let i = 0; i < 70; i++) {
    const a = R() * TAU, r = 30 + R() * 110, x = DISC.x + Math.cos(a) * r, y = DISC.y + Math.sin(a) * r, l = 3 + R() * 9, t = R() * TAU;
    g.strokeStyle = R() < 0.6 ? `rgba(120,160,205,${0.12 + R() * 0.18})` : `rgba(8,18,34,${0.2 + R() * 0.25})`;
    g.lineWidth = 0.6 + R() * 0.9;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(t) * l, y + Math.sin(t) * l); g.stroke();
  }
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
  g.strokeStyle = 'rgba(70,76,82,0.20)'; g.lineWidth = 16; circ(g, 0, 0, DISC.r * 0.77); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 3; circ(g, 0, 0, DISC.r * 0.7); g.stroke();
  // stamped size, and the balance hole drilled near the tyre
  g.save();
  g.rotate(-0.62);
  g.fillStyle = 'rgba(40,40,36,0.5)';
  g.font = '600 11px "Barlow Condensed", sans-serif';
  g.textAlign = 'center';
  g.fillText('GL 80', 0, -DISC.r * 0.64);
  g.fillStyle = 'rgba(255,255,255,0.25)';
  g.fillText('GL 80', 0.6, -DISC.r * 0.64 + 0.8);
  g.restore();
  {
    const a = 2.25, hx = Math.cos(a) * DISC.r * 0.84, hy = Math.sin(a) * DISC.r * 0.84;
    g.fillStyle = '#0d0e0f'; circ(g, hx, hy, 5); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 0.8; g.beginPath(); g.arc(hx, hy, 5.6, 0.2, 2); g.stroke();
  }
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
    // at nine o'clock, the arrow pointing the way the wheel runs: down the near side, toward the table
    const am = Math.PI, r = DISC.r * 0.8;
    g.translate(Math.cos(am) * r, Math.sin(am) * r);
    g.rotate(am - Math.PI / 2);
    g.scale(1, -1);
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
    // the bore through the thick wheel: dark at its wall, open in the middle
    g.fillStyle = rad(g, hx, hy, DISC.holeR * 0.45, DISC.holeR, [[0, 'rgba(4,10,20,0)'], [0.7, 'rgba(4,10,20,0.35)'], [1, 'rgba(4,10,20,0.75)']]);
    circ(g, hx, hy, DISC.holeR); g.fill();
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
  steel(() => circ(g, DISC.x, DISC.y, DISC.r), 1100, () => { const a = R() * TAU, r = Math.sqrt(R()) * DISC.r; return [DISC.x + Math.cos(a) * r, DISC.y + Math.sin(a) * r]; });
  steel(() => circ(g, PULLEY.x, PULLEY.y, PULLEY.r), 420, () => { const a = R() * TAU, r = Math.sqrt(R()) * PULLEY.r; return [PULLEY.x + Math.cos(a) * r, PULLEY.y + Math.sin(a) * r]; });
  steel(() => pCarr(g), 420, () => [CARR.x0 + R() * (CARR.x1 - CARR.x0), CARR.y0 + R() * (CARR.y1 - CARR.y0)]);
  steel(() => pPlate(g), 900, () => [PLATE.x0 + R() * (PLATE.x1 - PLATE.x0), PLATE.y0 + R() * (PLATE.y1 - PLATE.y0)]);
  for (const r of RODS) steel(() => pRod(g, r), 70, () => { const t = R(); return [r.ax + (r.bx - r.ax) * t + (R() - 0.5) * r.r * 2, r.ay + (r.by - r.ay) * t + (R() - 0.5) * r.r * 2]; }, 2);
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
  paintAirLines(g, scale);
  paintHousing(g, scale, R, deep);
  paintCables(g, scale);
  paintDiscBack(g, scale, rng(907)); // own stream, so the rest of the art keeps its look
  paintMotor(g, scale, R);
  paintPulley(g, scale, R);
  const [upper, ug] = mk(UPPER.w, UPPER.h, scale);
  ug.translate(-UPPER.x, -UPPER.y);
  paintUpper(ug, scale, R);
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
