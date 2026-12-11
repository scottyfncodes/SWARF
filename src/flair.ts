/**
 * Flair: the ridiculous things operators bolt onto a perfectly good sprayer.
 * Skins paint over the body; hats, faces and charms sit on the barrel. All of it
 * is visual only. The parts that move (googly pupils, a propeller, a swinging
 * charm, disco twinkles) are drawn live by the renderer from a little physics
 * state, so they wobble when the sprayer moves.
 */
import { Stops, lin, lit, rad, seeded, tone } from './paint';
import type { Cosmetic, Look } from './progress';
import { TAU } from './util';

type Ctx = CanvasRenderingContext2D;

/** Where the flair sits, in sprite units (pivot at the origin, tip up the screen). */
/** Flair is drawn a size up: a hat that fits is not funny. */
const K = 1.4, KC = 1.25;
export const FACE_Y = -24;
export const HAT_Y = FACE_Y - 15 * K;
export const CHARM_AT = { x: 25, y: -141 };
const EYE_X = 12.5, EYE_R = 10.5, PUPIL_R = 4.8, PUPIL_TRAVEL = EYE_R - PUPIL_R - 0.8;

export interface FlairState {
  /** googly pupil offsets and velocities: left x, y, right x, y */
  pupils: number[];
  pv: number[];
  /** propeller angle and spin rate */
  prop: number;
  spin: number;
  /** charm swing angle and angular velocity */
  swing: number;
  swingV: number;
  t: number;
}

/** At rest, with the sprite turned `rot` radians on screen: pupils and charm hang toward the floor. */
export function restFlair(rot = 0): FlairState {
  const gx = Math.sin(rot) * PUPIL_TRAVEL, gy = Math.cos(rot) * PUPIL_TRAVEL;
  return { pupils: [gx, gy, gx, gy], pv: [0, 0, 0, 0], prop: 0.6, spin: 0, swing: -rot, swingV: 0, t: 0 };
}

/**
 * Advance the wobbly bits. `rot` is the sprite's rotation on screen, (ax, ay)
 * the sprayer's acceleration in world units per second squared, `spin` how hard
 * the propeller should turn.
 */
export function stepFlair(s: FlairState, dt: number, rot: number, ax: number, ay: number, spin: number) {
  if (!(dt > 0)) return;
  dt = Math.min(dt, 1 / 30);
  const c = Math.cos(rot), sn = Math.sin(rot);
  // gravity, plus the kick from the sprayer being shoved around, in sprite space
  const k = 0.35;
  const ex = sn * 980 - (ax * c + ay * sn) * k;
  const ey = c * 980 - (-ax * sn + ay * c) * k;
  for (let i = 0; i < 4; i += 2) {
    let px = s.pupils[i], py = s.pupils[i + 1], vx = s.pv[i], vy = s.pv[i + 1];
    vx += (ex * 0.9 - px * 18) * dt; vy += (ey * 0.9 - py * 18) * dt;
    const damp = Math.exp(-2.2 * dt);
    vx *= damp; vy *= damp;
    px += vx * dt; py += vy * dt;
    const d = Math.hypot(px, py);
    if (d > PUPIL_TRAVEL) {
      const nx = px / d, ny = py / d, vn = vx * nx + vy * ny;
      px = nx * PUPIL_TRAVEL; py = ny * PUPIL_TRAVEL;
      if (vn > 0) { vx -= 1.5 * vn * nx; vy -= 1.5 * vn * ny; } // a little rattle off the rim
    }
    s.pupils[i] = px; s.pupils[i + 1] = py; s.pv[i] = vx; s.pv[i + 1] = vy;
  }
  const target = Math.atan2(-ex, ey);
  let d = target - s.swing;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  s.swingV += (d * 38 - s.swingV * 2.4) * dt;
  s.swing = Math.max(-1.7, Math.min(1.7, s.swing + s.swingV * dt));
  s.spin += (spin - s.spin) * Math.min(1, dt * 3);
  s.prop += s.spin * dt;
  s.t += dt;
}

const hashId = (id: string) => { let h = 2166136261; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); return h >>> 0; };

function blob(g: Ctx, R: () => number, x: number, y: number, r: number, stretch = 1) {
  const n = 9, pts: [number, number][] = [];
  const rot = R() * TAU;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, rr = r * (0.62 + 0.55 * R());
    const lx = Math.cos(a) * rr * stretch, ly = Math.sin(a) * rr;
    pts.push([x + lx * Math.cos(rot) - ly * Math.sin(rot), y + lx * Math.sin(rot) + ly * Math.cos(rot)]);
  }
  g.beginPath();
  const mid = (i: number) => [(pts[i % n][0] + pts[(i + 1) % n][0]) / 2, (pts[i % n][1] + pts[(i + 1) % n][1]) / 2];
  const m0 = mid(n - 1);
  g.moveTo(m0[0], m0[1]);
  for (let i = 0; i < n; i++) { const m = mid(i); g.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]); }
  g.closePath();
  g.fill();
}

function sparkle(g: Ctx, x: number, y: number, r: number, a: number) {
  if (a <= 0.01) return;
  g.save();
  g.globalAlpha = a;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.moveTo(x, y - r); g.quadraticCurveTo(x, y, x + r * 0.28, y); g.quadraticCurveTo(x, y, x, y + r);
  g.quadraticCurveTo(x, y, x - r * 0.28, y); g.quadraticCurveTo(x, y, x, y - r);
  g.moveTo(x - r * 0.8, y); g.quadraticCurveTo(x, y, x, y - r * 0.2); g.quadraticCurveTo(x, y, x + r * 0.8, y);
  g.quadraticCurveTo(x, y, x, y + r * 0.2); g.quadraticCurveTo(x, y, x - r * 0.8, y);
  g.fill();
  g.fillStyle = rad(g, x, y, 0, r * 0.8, [[0, 'rgba(255,255,255,0.8)'], [1, 'rgba(255,255,255,0)']]);
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.restore();
}

/** Mirror tiles: the disco skin and the mini disco ball. */
function tiles(g: Ctx, R: () => number, x0: number, y0: number, x1: number, y1: number, t: number) {
  g.fillStyle = '#2b2f35';
  g.fillRect(x0, y0, x1 - x0, y1 - y0);
  const glint = ['#ff7ad9', '#7af0ff', '#fff27a', '#b48cff'];
  for (let y = y0; y < y1; y += t)
    for (let x = x0; x < x1; x += t) {
      const r = R();
      g.fillStyle = r > 0.92 ? glint[(R() * 4) | 0] : `hsl(212, 9%, ${Math.round(40 + R() * 54)}%)`;
      g.fillRect(x + 0.55, y + 0.55, t - 1.1, t - 1.1);
    }
}

const WRAP: Stops = [[0, 'rgba(0,0,0,0.55)'], [0.2, 'rgba(0,0,0,0.12)'], [0.34, 'rgba(255,255,255,0.3)'], [0.44, 'rgba(255,255,255,0.04)'], [0.75, 'rgba(0,0,0,0.2)'], [1, 'rgba(0,0,0,0.6)']];
const RAINBOW = ['#ff3b3b', '#ff9a1f', '#ffe23a', '#3fd16b', '#2f8cff', '#9b5cff'];

/**
 * Paint a patterned skin over one body part already filled in its base colour.
 * `path` traces the part; it spans x in [-hw, hw] and y in [y0, y1].
 */
export function paintSkin(g: Ctx, body: Cosmetic, path: () => void, hw: number, y0: number, y1: number, scale: number, part = 0) {
  const st = body.style;
  if (!st) return;
  const R = seeded(hashId(body.id) + part * 7919);
  const x0 = -hw, x1 = hw, w = x1 - x0, h = y1 - y0;
  g.save();
  path();
  g.clip();
  if (st === 'banana') {
    g.fillStyle = body.c; g.fillRect(x0, y0, w, h);
    if (part === 0) { g.fillStyle = lin(g, 0, y0, 0, y0 + 46, [[0, 'rgba(120,160,30,0.7)'], [1, 'rgba(120,160,30,0)']]); g.fillRect(x0, y0, w, 46); }
    for (let i = 0; i < w * h * 0.03; i++) {
      g.fillStyle = `rgba(${90 + R() * 30},${60 + R() * 20},20,${0.35 + R() * 0.5})`;
      g.beginPath(); g.arc(x0 + R() * w, y0 + R() * h, 0.5 + R() * 1.3, 0, TAU); g.fill();
    }
    g.fillStyle = 'rgba(110,70,20,0.45)';
    for (let i = 0; i < 4; i++) blob(g, R, x0 + R() * w, y0 + R() * h, 2.5 + R() * 3, 1.6);
  } else if (st === 'cow') {
    g.fillStyle = body.c; g.fillRect(x0, y0, w, h);
    g.fillStyle = body.c2 ?? '#111';
    for (let i = 0; i < Math.max(3, (w * h) / 900); i++) blob(g, R, x0 + R() * w, y0 + R() * h, 8 + R() * 9, 1.3);
  } else if (st === 'camo') {
    g.fillStyle = body.c; g.fillRect(x0, y0, w, h);
    for (const col of ['#3b4526', '#8b8a57', '#26281c']) {
      g.fillStyle = col;
      for (let i = 0; i < (w * h) / 520; i++) blob(g, R, x0 + R() * w, y0 + R() * h, 5 + R() * 7, 1.7);
    }
  } else if (st === 'leopard') {
    g.fillStyle = rad(g, 0, (y0 + y1) / 2, 0, Math.max(w, h) * 0.7, [[0, tone(body.c, 1.15)], [1, tone(body.c, 0.85)]]);
    g.fillRect(x0, y0, w, h);
    for (let i = 0; i < (w * h) / 150; i++) {
      const x = x0 + R() * w, y = y0 + R() * h, r = 3 + R() * 2.6;
      g.fillStyle = tone(body.c, 0.72);
      g.beginPath(); g.ellipse(x, y, r * 0.75, r * 0.6, R() * 3, 0, TAU); g.fill();
      g.strokeStyle = body.c2 ?? '#2a1a0c'; g.lineWidth = 1.9; g.lineCap = 'round';
      for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + R() * 0.6; g.beginPath(); g.arc(x, y, r, a, a + 0.9 + R() * 0.5); g.stroke(); }
    }
  } else if (st === 'rainbow') {
    g.save();
    g.rotate(-0.42);
    const band = 6.5;
    for (let y = -200, i = 0; y < 200; y += band, i++) { g.fillStyle = RAINBOW[i % 6]; g.fillRect(-200, y, 400, band + 0.4); }
    g.restore();
  } else if (st === 'galaxy') {
    g.fillStyle = body.c; g.fillRect(x0, y0, w, h);
    g.globalCompositeOperation = 'lighter';
    for (const [col, n] of [['rgba(255,70,190,0.5)', 3], ['rgba(70,150,255,0.5)', 3], ['rgba(150,90,255,0.45)', 2]] as [string, number][])
      for (let i = 0; i < n; i++) {
        const x = x0 + R() * w, y = y0 + R() * h, r = 14 + R() * 18;
        g.fillStyle = rad(g, x, y, 0, r, [[0, col], [1, 'rgba(0,0,0,0)']]);
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
    g.globalCompositeOperation = 'source-over';
    for (let i = 0; i < (w * h) / 60; i++) {
      g.fillStyle = `rgba(255,255,255,${0.4 + R() * 0.6})`;
      g.beginPath(); g.arc(x0 + R() * w, y0 + R() * h, 0.25 + R() * 0.7, 0, TAU); g.fill();
    }
    for (let i = 0; i < 2; i++) sparkle(g, x0 + R() * w, y0 + R() * h, 4 + R() * 2, 0.9);
  } else if (st === 'neon') {
    g.fillStyle = body.c; g.fillRect(x0, y0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.04)'; g.lineWidth = 1;
    for (let y = y0; y < y1; y += 9) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); }
  } else if (st === 'disco') {
    tiles(g, R, x0, y0, x1, y1, 6.5);
  }
  // wrap the print round the cylinder
  g.fillStyle = lin(g, x0, 0, x1, 0, st === 'disco' ? [[0, 'rgba(0,0,0,0.5)'], [0.3, 'rgba(255,255,255,0.18)'], [0.5, 'rgba(0,0,0,0)'], [0.8, 'rgba(0,0,0,0.3)'], [1, 'rgba(0,0,0,0.6)']] : WRAP);
  g.fillRect(x0 - 2, y0 - 2, w + 4, h + 4);
  if (st === 'disco') for (let i = 0; i < 3; i++) sparkle(g, x0 + w * (0.2 + R() * 0.6), y0 + R() * h, 5, 0.85);
  g.restore();
  if (st === 'neon') neonTubes(g, body, part, scale);
}

function glowLine(g: Ctx, color: string, width: number, scale: number, trace: () => void) {
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  trace();
  g.shadowColor = color;
  g.strokeStyle = color;
  g.lineWidth = width;
  g.shadowBlur = 14 * scale; g.stroke();
  g.shadowBlur = 5 * scale; g.stroke();
  g.shadowBlur = 0;
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = width * 0.38;
  g.stroke();
  g.restore();
}

function neonTubes(g: Ctx, body: Cosmetic, part: number, scale: number) {
  const pink = body.c2 ?? '#ff3bd4', cyan = '#3ff3ff';
  if (part === 0) {
    glowLine(g, pink, 3.2, scale, () => { g.beginPath(); g.moveTo(-14, -118); g.lineTo(-23, 2); g.moveTo(14, -118); g.lineTo(23, 2); });
    glowLine(g, cyan, 3.2, scale, () => { g.beginPath(); g.moveTo(5, -112); g.lineTo(-6, -78); g.lineTo(6, -74); g.lineTo(-7, -34); g.lineTo(7, -38); g.lineTo(-2, -8); });
  } else {
    glowLine(g, cyan, 3, scale, () => { g.beginPath(); g.roundRect(-28, 4, 56, 70, [16, 16, 22, 22]); });
  }
}

// ======================================================================= hats

function pom(g: Ctx, x: number, y: number, r: number, col: string) {
  g.fillStyle = col;
  for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; g.beginPath(); g.arc(x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78, r * 0.36, 0, TAU); g.fill(); }
  g.fillStyle = rad(g, x, y, 0, r, [[0, tone(col, 1.25)], [0.7, col], [1, tone(col, 0.75)]], x - r * 0.35, y - r * 0.4);
  g.beginPath(); g.arc(x, y, r * 0.86, 0, TAU); g.fill();
}

const domePath = (g: Ctx, hw: number, ht: number, base = -3) => {
  g.beginPath(); g.moveTo(-hw, base); g.bezierCurveTo(-hw - 1, base - ht * 1.3, hw + 1, base - ht * 1.3, hw, base); g.closePath();
};

function paintHat(g: Ctx, c: Cosmetic) {
  const st = c.style;
  if (!st || st === 'none') return;
  g.save();
  g.translate(0, HAT_Y);
  g.scale(K, K);
  g.lineJoin = 'round';
  // contact shadow on the barrel
  g.fillStyle = 'rgba(0,0,0,0.32)';
  g.beginPath(); g.ellipse(2, 3, st === 'cowboy' ? 42 : st === 'viking' ? 30 : 29, 6, 0, 0, TAU); g.fill();
  const c2 = c.c2 ?? '#ffffff';
  if (st === 'hard') {
    g.fillStyle = lin(g, -27, 0, 27, 0, lit(c.c, 'satin'));
    domePath(g, 26, 31); g.fill();
    g.fillStyle = lin(g, -6, 0, 6, 0, lit(tone(c.c, 1.06), 'satin'));
    g.beginPath(); g.moveTo(-5, -4); g.lineTo(-5, -32); g.quadraticCurveTo(0, -37, 5, -32); g.lineTo(5, -4); g.closePath(); g.fill();
    g.fillStyle = '#f4f4f0'; g.beginPath(); g.roundRect(-21, -24, 10, 10, 2); g.fill();
    g.fillStyle = '#2fa84f'; g.fillRect(-17.3, -22.5, 2.6, 7); g.fillRect(-19.5, -20.3, 7, 2.6);
    g.fillStyle = lin(g, -35, 0, 35, 0, lit(tone(c.c, 0.88), 'satin'));
    g.beginPath(); g.roundRect(-35, -8, 70, 9, 4.5); g.fill();
  } else if (st === 'toque') {
    g.save();
    domePath(g, 24, 34, -8);
    g.fillStyle = lin(g, -25, 0, 25, 0, lit(c.c, 'matte')); g.fill();
    g.clip();
    g.fillStyle = lin(g, -25, 0, 25, 0, lit(c2, 'matte'));
    g.fillRect(-30, -28, 60, 6); g.fillRect(-30, -41, 60, 5);
    g.strokeStyle = 'rgba(0,0,0,0.16)'; g.lineWidth = 1;
    for (let x = -26; x <= 26; x += 4) { g.beginPath(); g.moveTo(x, -6); g.lineTo(x * 0.55, -52); g.stroke(); }
    g.restore();
    g.fillStyle = lin(g, -27, 0, 27, 0, lit(c2, 'matte'));
    g.beginPath(); g.roundRect(-27, -15, 54, 16, 6); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.2)'; g.lineWidth = 1;
    for (let x = -24; x <= 24; x += 3.4) { g.beginPath(); g.moveTo(x, -12.5); g.lineTo(x, -1.5); g.stroke(); }
    pom(g, 0, -50, 11, c2);
  } else if (st === 'party') {
    g.save();
    g.rotate(-0.17);
    g.beginPath(); g.moveTo(-18, -2); g.lineTo(0, -64); g.lineTo(18, -2); g.quadraticCurveTo(0, 4, -18, -2); g.closePath();
    g.fillStyle = lin(g, -18, 0, 18, 0, lit(c.c, 'satin')); g.fill();
    g.save();
    g.clip();
    g.fillStyle = c2;
    for (let k = 0; k < 6; k++) { const y = -4 - k * 12; g.beginPath(); g.moveTo(-30, y); g.lineTo(30, y - 9); g.lineTo(30, y - 4); g.lineTo(-30, y + 5); g.closePath(); g.fill(); }
    g.fillStyle = lin(g, -18, 0, 18, 0, [[0, 'rgba(0,0,0,0.45)'], [0.35, 'rgba(255,255,255,0.18)'], [0.55, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.45)']]);
    g.fillRect(-20, -66, 40, 70);
    g.restore();
    // elastic
    g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(-17, -1); g.quadraticCurveTo(-24, 10, -20, 20); g.stroke();
    pom(g, 0, -65, 6.5, c2);
    g.restore();
  } else if (st === 'cone') {
    g.fillStyle = lin(g, -28, 0, 28, 0, lit(tone(c.c, 0.72), 'satin'));
    g.beginPath(); g.roundRect(-28, -7, 56, 8, 2); g.fill();
    g.save();
    g.beginPath(); g.moveTo(-21, -6); g.lineTo(-5, -68); g.quadraticCurveTo(0, -71, 5, -68); g.lineTo(21, -6); g.closePath();
    g.fillStyle = lin(g, -21, 0, 21, 0, lit(c.c, 'satin')); g.fill();
    g.clip();
    g.fillStyle = lin(g, -21, 0, 21, 0, lit('#eeeee8', 'satin'));
    g.fillRect(-30, -47, 60, 9); g.fillRect(-30, -28, 60, 8);
    g.restore();
  } else if (st === 'propeller') {
    g.save();
    domePath(g, 25, 27, -4);
    g.fillStyle = c.c; g.fill();
    g.clip();
    for (let i = -3; i <= 3; i++) {
      g.fillStyle = i & 1 ? c2 : i === 0 ? '#ffd23f' : c.c;
      g.beginPath(); g.moveTo(i * 9 - 4.5, -2); g.lineTo(i * 9 + 4.5, -2); g.lineTo(i * 3.6 + 1.8, -38); g.lineTo(i * 3.6 - 1.8, -38); g.closePath(); g.fill();
    }
    g.fillStyle = lin(g, -25, 0, 25, 0, WRAP); g.fillRect(-26, -40, 52, 40);
    g.restore();
    g.fillStyle = lin(g, -27, 0, 27, 0, lit(tone(c.c, 0.75), 'satin'));
    g.beginPath(); g.ellipse(0, -3, 28, 6.5, 0, 0, Math.PI); g.fill();
    g.fillStyle = lin(g, -2, 0, 2, 0, lit('#9aa1a8', 'metal')); g.fillRect(-1.6, -44, 3.2, 12);
    g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(0, -33, 3.2, 0, TAU); g.fill();
  } else if (st === 'chef') {
    for (const [x, y, r] of [[-8, -46, 13], [9, -47, 13], [-17, -32, 12], [17, -32, 12], [0, -36, 15]]) {
      g.fillStyle = rad(g, x, y, 1, r + 5, [[0, '#ffffff'], [0.55, '#efefe9'], [1, '#c4c4bc']], x - 4, y - 5);
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    }
    g.fillStyle = lin(g, -21, 0, 21, 0, lit('#ecece6', 'matte'));
    g.beginPath(); g.roundRect(-21, -22, 42, 22, 3); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 1;
    for (let x = -16; x <= 16; x += 5.3) { g.beginPath(); g.moveTo(x, -20); g.lineTo(x, -2); g.stroke(); }
  } else if (st === 'cowboy') {
    g.fillStyle = lin(g, -21, 0, 21, 0, lit(c.c, 'matte'));
    g.beginPath(); g.moveTo(-18, -6); g.lineTo(-21, -40); g.quadraticCurveTo(-11, -50, 0, -42); g.quadraticCurveTo(11, -50, 21, -40); g.lineTo(18, -6); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(0, -42); g.lineTo(0, -31); g.stroke();
    g.fillStyle = tone(c.c, 0.42); g.beginPath(); g.moveTo(-19.6, -17); g.lineTo(19.6, -17); g.lineTo(19, -10); g.lineTo(-19, -10); g.closePath(); g.fill();
    g.fillStyle = lin(g, -3, 0, 3, 0, lit('#d8dde2', 'metal')); g.beginPath(); g.arc(-11, -13.5, 2.6, 0, TAU); g.fill();
    g.fillStyle = lin(g, -47, 0, 47, 0, lit(tone(c.c, 0.9), 'matte'));
    g.beginPath(); g.moveTo(-47, -18); g.quadraticCurveTo(-41, -5, -20, -7); g.lineTo(20, -7); g.quadraticCurveTo(41, -5, 47, -18);
    g.quadraticCurveTo(47, -1, 28, 3); g.quadraticCurveTo(0, 7, -28, 3); g.quadraticCurveTo(-47, -1, -47, -18); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(255,240,220,0.25)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(-44, -15); g.quadraticCurveTo(-39, -5, -20, -6); g.moveTo(20, -6); g.quadraticCurveTo(39, -5, 44, -15); g.stroke();
  } else if (st === 'top') {
    g.fillStyle = lin(g, -34, 0, 34, 0, lit(c.c, 'satin'));
    g.beginPath(); g.ellipse(0, -5, 33, 7, 0, 0, TAU); g.fill();
    g.save();
    g.beginPath(); g.moveTo(-17, -6); g.lineTo(-19.5, -60); g.lineTo(19.5, -60); g.lineTo(17, -6); g.closePath();
    g.fillStyle = lin(g, -20, 0, 20, 0, lit(c.c, 'satin')); g.fill();
    g.clip();
    g.fillStyle = lin(g, -20, 0, 20, 0, lit(c2, 'satin')); g.fillRect(-25, -19, 50, 10);
    g.restore();
    g.fillStyle = lin(g, -20, 0, 20, 0, lit(tone(c.c, 1.3), 'satin'));
    g.beginPath(); g.ellipse(0, -60, 19.5, 4.6, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.2)'; g.lineWidth = 1.2;
    g.beginPath(); g.ellipse(0, -5, 33, 7, 0, 0.15, Math.PI - 0.15); g.stroke();
  } else if (st === 'viking') {
    for (const s of [-1, 1]) {
      g.fillStyle = lin(g, s * 18, -12, s * 48, -60, [[0, tone(c2, 0.7)], [0.5, c2], [1, tone(c2, 1.1)]]);
      g.beginPath(); g.moveTo(s * 18, -10); g.quadraticCurveTo(s * 47, -11, s * 48, -60); g.quadraticCurveTo(s * 36, -28, s * 18, -26); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(110,90,60,0.45)'; g.lineWidth = 1;
      for (let k = 0; k < 4; k++) { const x = s * (24 + k * 5); g.beginPath(); g.moveTo(x, -9 - k * 3); g.lineTo(x + s * 2, -25 - k * 5); g.stroke(); }
    }
    g.fillStyle = lin(g, -26, 0, 26, 0, lit(c.c, 'metal'));
    domePath(g, 25, 33, -4); g.fill();
    g.fillStyle = lin(g, -5, 0, 5, 0, lit(tone(c.c, 0.8), 'metal'));
    g.beginPath(); g.roundRect(-4, -46, 8, 38, 3); g.fill();
    g.fillStyle = lin(g, -27, 0, 27, 0, lit(tone(c.c, 0.82), 'metal'));
    g.beginPath(); g.roundRect(-27, -12, 54, 10, 3); g.fill();
    for (let x = -21; x <= 21; x += 7) { g.fillStyle = '#e6eaee'; g.beginPath(); g.arc(x, -7, 1.6, 0, TAU); g.fill(); }
  } else if (st === 'crown') {
    g.fillStyle = lin(g, -26, 0, 26, 0, lit(c.c, 'chrome'));
    g.beginPath(); g.moveTo(-23, -2); g.lineTo(-26, -36); g.lineTo(-13, -21); g.lineTo(0, -42); g.lineTo(13, -21); g.lineTo(26, -36); g.lineTo(23, -2); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(90,60,0,0.6)'; g.lineWidth = 1; g.stroke();
    g.fillStyle = lin(g, -24, 0, 24, 0, lit(tone(c.c, 0.9), 'metal'));
    g.beginPath(); g.roundRect(-24, -13, 48, 11, 2); g.fill();
    for (const [x, col] of [[-13, '#d11a2a'], [0, '#1a5ad1'], [13, '#18a050']] as [number, string][]) {
      g.fillStyle = rad(g, x, -7.5, 0, 3.4, [[0, tone(col, 1.5)], [1, col]], x - 1, -8.6);
      g.beginPath(); g.arc(x, -7.5, 3, 0, TAU); g.fill();
    }
    for (const [x, y] of [[-26, -37], [0, -43], [26, -37]]) { g.fillStyle = rad(g, x, y, 0, 3, [[0, '#fff6c8'], [1, c.c]], x - 1, y - 1); g.beginPath(); g.arc(x, y, 2.8, 0, TAU); g.fill(); }
  }
  g.restore();
}

// ====================================================================== faces

function starPath(g: Ctx, x: number, y: number, ro: number, ri: number) {
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i & 1 ? ri : ro; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
  g.closePath();
}
function heartPath(g: Ctx, x: number, y: number, s: number) {
  g.beginPath();
  g.moveTo(x, y + s * 0.85);
  g.bezierCurveTo(x - s * 1.35, y + s * 0.05, x - s * 0.85, y - s * 1.05, x, y - s * 0.38);
  g.bezierCurveTo(x + s * 0.85, y - s * 1.05, x + s * 1.35, y + s * 0.05, x, y + s * 0.85);
  g.closePath();
}
const LENS: Stops = [[0, '#160a22'], [0.55, '#3a1846'], [1, '#7a2f66']];

function glasses(g: Ctx, frame: string, lens: (s: number) => void, fw = 2.4) {
  g.strokeStyle = frame; g.lineWidth = 1.8;
  g.beginPath(); g.moveTo(-23, -3); g.lineTo(-29.5, -4); g.moveTo(23, -3); g.lineTo(29.5, -4); g.stroke();
  for (const s of [-1, 1]) {
    lens(s);
    g.save();
    g.clip();
    g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(s * EYE_X - 9, 6); g.lineTo(s * EYE_X + 3, -10); g.stroke();
    g.restore();
    lens(s);
    g.strokeStyle = frame; g.lineWidth = fw; g.stroke();
  }
  g.strokeStyle = frame; g.lineWidth = 2;
  g.beginPath(); g.moveTo(-4, -3); g.quadraticCurveTo(0, -6, 4, -3); g.stroke();
}

function stache(g: Ctx, y: number, col: string, w = 1) {
  g.fillStyle = lin(g, 0, y - 5, 0, y + 7, [[0, tone(col, 1.5)], [0.45, col], [1, tone(col, 0.55)]]);
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(0, y - 3);
    g.bezierCurveTo(s * 8 * w, y - 7, s * 16 * w, y - 3, s * 19 * w, y + 1);
    g.bezierCurveTo(s * 23 * w, y + 4, s * 28 * w, y + 1, s * 27 * w, y - 6);
    g.bezierCurveTo(s * 31 * w, y + 4, s * 24 * w, y + 9, s * 18 * w, y + 6);
    g.bezierCurveTo(s * 12 * w, y + 4, s * 6 * w, y + 5, 0, y + 3);
    g.closePath();
    g.fill();
  }
}

function paintFace(g: Ctx, c: Cosmetic) {
  const st = c.style;
  if (!st || st === 'none') return;
  g.save();
  g.translate(0, FACE_Y);
  g.scale(K, K);
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (st === 'googly') {
    for (const s of [-1, 1]) {
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.arc(s * EYE_X + 1, 1.5, EYE_R, 0, TAU); g.fill();
      g.fillStyle = rad(g, s * EYE_X, 0, 0, EYE_R, [[0, '#ffffff'], [0.75, '#f4f4f0'], [1, '#c8c8c2']], s * EYE_X - 3, -3);
      g.beginPath(); g.arc(s * EYE_X, 0, EYE_R, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 1.1; g.stroke();
    }
  } else if (st === 'aviators') {
    const lens = (s: number) => {
      g.beginPath(); g.moveTo(s * 3.5, -7); g.bezierCurveTo(s * 3, -11, s * 24, -11, s * 24, -4); g.bezierCurveTo(s * 24, 8, s * 14, 11.5, s * 9, 9); g.bezierCurveTo(s * 3, 6, s * 3.5, 0, s * 3.5, -7); g.closePath();
      g.fillStyle = lin(g, 0, -10, 0, 10, [[0, '#2b1c08'], [0.5, '#6b4a18'], [1, '#d9a94a']]); g.fill();
    };
    glasses(g, c.c, lens, 1.6);
    g.strokeStyle = c.c; g.lineWidth = 1.4; g.beginPath(); g.moveTo(-4, -8.5); g.lineTo(4, -8.5); g.stroke();
  } else if (st === 'stars') {
    glasses(g, c.c, (s) => { starPath(g, s * EYE_X, 0, 13, 6); g.fillStyle = lin(g, 0, -12, 0, 12, LENS); g.fill(); });
  } else if (st === 'hearts') {
    glasses(g, c.c, (s) => { heartPath(g, s * EYE_X, 0.5, 10.5); g.fillStyle = lin(g, 0, -10, 0, 10, [[0, '#ff7aa6'], [1, '#b0124a']]); g.fill(); });
  } else if (st === '3d') {
    const cols = ['rgba(230,30,50,0.88)', 'rgba(30,200,235,0.88)'];
    glasses(g, c.c, (s) => { g.beginPath(); g.roundRect(s > 0 ? 3.5 : -23.5, -8, 20, 15, 2.5); g.fillStyle = cols[s > 0 ? 1 : 0]; g.fill(); }, 3.2);
  } else if (st === 'goggles') {
    g.fillStyle = c.c; g.fillRect(-30, -5, 60, 10);
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(-30, -2.2, 60, 1.6);
    g.fillStyle = '#101113'; g.beginPath(); g.roundRect(-26, -13, 52, 25, 11); g.fill();
    g.save();
    g.beginPath(); g.roundRect(-23, -10.5, 46, 20, 9);
    g.fillStyle = lin(g, 0, -10, 0, 10, [[0, '#ffd24a'], [0.4, '#ff6a2a'], [0.72, '#c2338f'], [1, '#3a2a8a']]); g.fill();
    g.clip();
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.moveTo(-18, 10); g.lineTo(-6, -11); g.lineTo(-1, -11); g.lineTo(-13, 10); g.fill();
    g.restore();
    g.fillStyle = '#101113'; g.beginPath(); g.arc(0, 12, 5, Math.PI, 0); g.fill();
  } else if (st === 'monocle') {
    g.strokeStyle = '#1b1b1d'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(-19, -14); g.quadraticCurveTo(-12, -19, -5, -15); g.stroke();
    g.fillStyle = '#1b1b1d'; g.beginPath(); g.arc(-EYE_X, 0, 2.4, 0, TAU); g.fill();
    g.fillStyle = 'rgba(210,235,255,0.25)'; g.beginPath(); g.arc(EYE_X, 0, 10, 0, TAU); g.fill();
    g.fillStyle = '#1b1b1d'; g.beginPath(); g.arc(EYE_X, 0.5, 3.6, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 1.3; g.beginPath(); g.arc(EYE_X, 0, 7, -2.6, -1.6); g.stroke();
    g.strokeStyle = lin(g, 2, 0, 23, 0, lit(c.c, 'metal')); g.lineWidth = 2.4; g.beginPath(); g.arc(EYE_X, 0, 10, 0, TAU); g.stroke();
    g.fillStyle = c.c;
    for (let i = 0; i <= 9; i++) { const t = i / 9, x = 22 + 6 * t + 3 * Math.sin(t * 3), y = 4 + 34 * t; g.beginPath(); g.arc(x, y, 0.9, 0, TAU); g.fill(); }
  } else if (st === 'groucho') {
    g.strokeStyle = '#141414'; g.lineWidth = 4;
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 4, -14); g.quadraticCurveTo(s * 13, -21, s * 22, -13); g.stroke(); }
    for (const s of [-1, 1]) {
      g.fillStyle = 'rgba(220,240,255,0.3)'; g.beginPath(); g.arc(s * EYE_X, 0, 9, 0, TAU); g.fill();
      g.fillStyle = '#141414'; g.beginPath(); g.arc(s * EYE_X, 1, 2.6, 0, TAU); g.fill();
      g.strokeStyle = '#141414'; g.lineWidth = 3; g.beginPath(); g.arc(s * EYE_X, 0, 9, 0, TAU); g.stroke();
    }
    g.lineWidth = 2.6; g.beginPath(); g.moveTo(-4, -2); g.lineTo(4, -2); g.stroke();
    g.fillStyle = rad(g, 0, 10, 0, 11, [[0, '#f4c9a8'], [0.7, '#e0a27e'], [1, '#b8765a']], -2.5, 7);
    g.beginPath(); g.ellipse(0, 10, 7.5, 9.5, 0, 0, TAU); g.fill();
    stache(g, 19, '#141414', 0.75);
  } else if (st === 'stache') {
    stache(g, 7, c.c);
  }
  g.restore();
}

// ===================================================================== charms

function paintCharm(g: Ctx, c: Cosmetic, swing: number) {
  const st = c.style;
  if (!st || st === 'none') return;
  g.save();
  g.translate(CHARM_AT.x, CHARM_AT.y);
  g.scale(KC, KC);
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = lin(g, -4, 0, 4, 0, lit('#b9bec4', 'metal')); g.lineWidth = 1.7;
  g.beginPath(); g.arc(0, 0, 3.6, 0, TAU); g.stroke();
  g.rotate(swing);
  const L = 13;
  const string = (x = 0, y = L) => {
    g.strokeStyle = 'rgba(30,30,30,0.85)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, 3.6); g.lineTo(x, y); g.stroke();
  };
  if (st === 'pine') {
    string();
    g.fillStyle = '#6a4a2a'; g.fillRect(-1.6, L + 26, 3.2, 5);
    for (const [y, w] of [[L, 6], [L + 8, 9], [L + 16, 12]]) {
      g.fillStyle = lin(g, -w, 0, w, 0, [[0, tone(c.c, 0.6)], [0.4, tone(c.c, 1.15)], [1, tone(c.c, 0.7)]]);
      g.beginPath(); g.moveTo(0, y - 2); g.lineTo(w, y + 11); g.lineTo(-w, y + 11); g.closePath(); g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(-7, L + 18, 14, 3);
  } else if (st === 'duck') {
    string(0, L - 1);
    g.fillStyle = rad(g, 2, L + 15, 1, 12, [[0, tone(c.c, 1.3)], [0.6, c.c], [1, tone(c.c, 0.7)]], -1, L + 11);
    g.beginPath(); g.ellipse(2, L + 15, 10.5, 7.5, 0, 0, TAU); g.fill();
    g.beginPath(); g.moveTo(10, L + 12); g.lineTo(15, L + 6); g.lineTo(12, L + 15); g.closePath(); g.fill();
    g.fillStyle = rad(g, -3, L + 5, 1, 8, [[0, tone(c.c, 1.3)], [0.7, c.c], [1, tone(c.c, 0.75)]], -5, L + 3);
    g.beginPath(); g.arc(-3, L + 5, 6.4, 0, TAU); g.fill();
    g.fillStyle = '#ff8a1a'; g.beginPath(); g.ellipse(-10, L + 6.5, 4, 2, 0.1, 0, TAU); g.fill();
    g.fillStyle = '#111'; g.beginPath(); g.arc(-5, L + 3.8, 1.2, 0, TAU); g.fill();
    g.strokeStyle = tone(c.c, 0.6); g.lineWidth = 1; g.beginPath(); g.moveTo(-2, L + 14); g.quadraticCurveTo(4, L + 18, 8, L + 13); g.stroke();
  } else if (st === 'ski') {
    string();
    g.fillStyle = lin(g, -3.5, 0, 3.5, 0, lit(c.c, 'satin'));
    g.beginPath(); g.moveTo(-3.2, L + 40); g.lineTo(-3.2, L + 6); g.quadraticCurveTo(-3.2, L - 1, 2, L); g.quadraticCurveTo(3.2, L + 2, 3.2, L + 6); g.lineTo(3.2, L + 40); g.quadraticCurveTo(0, L + 42, -3.2, L + 40); g.closePath(); g.fill();
    g.strokeStyle = '#d8dde2'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-3.4, L + 6); g.lineTo(-3.4, L + 40); g.stroke();
    g.fillStyle = '#2a2c2f'; g.fillRect(-4.5, L + 20, 9, 7);
    g.fillStyle = '#e23b3b'; g.fillRect(-4.5, L + 20, 9, 2);
  } else if (st === 'dice') {
    for (const [x, y, r] of [[-8, L + 8, -0.28], [9, L + 12, 0.33]]) {
      g.save();
      string(x, y - 7);
      g.translate(x, y); g.rotate(r);
      g.strokeStyle = tone(c.c, 1.25); g.lineWidth = 1.2;
      for (let i = 0; i < 36; i++) { const a = (i / 36) * TAU, rr = 8.4; g.beginPath(); g.moveTo(Math.cos(a) * rr * 0.8, Math.sin(a) * rr * 0.8); g.lineTo(Math.cos(a) * (rr + 1.4), Math.sin(a) * (rr + 1.4)); g.stroke(); }
      g.fillStyle = rad(g, 0, 0, 1, 10, [[0, tone(c.c, 1.2)], [1, tone(c.c, 0.75)]], -2, -2);
      g.beginPath(); g.roundRect(-7, -7, 14, 14, 3.5); g.fill();
      g.fillStyle = '#111';
      const pips = x < 0 ? [[-3.5, -3.5], [3.5, 3.5], [0, 0]] : [[-3.5, -3.5], [3.5, -3.5], [-3.5, 3.5], [3.5, 3.5]];
      for (const [px, py] of pips) { g.beginPath(); g.arc(px, py, 1.4, 0, TAU); g.fill(); }
      g.restore();
    }
  } else if (st === 'cowbell') {
    string(0, L - 2);
    g.strokeStyle = '#3a2a1a'; g.lineWidth = 2; g.beginPath(); g.arc(0, L, 3, Math.PI, 0); g.stroke();
    g.fillStyle = lin(g, -10, 0, 10, 0, lit(c.c, 'metal'));
    g.beginPath(); g.moveTo(-5.5, L); g.lineTo(5.5, L); g.lineTo(10, L + 20); g.lineTo(-10, L + 20); g.closePath(); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(-6.8, L + 4.5, 13.6, 2.2);
    g.fillStyle = '#1b1712'; g.beginPath(); g.ellipse(0, L + 20, 10, 2.6, 0, 0, TAU); g.fill();
    g.fillStyle = '#56504a'; g.beginPath(); g.arc(1.5, L + 22.5, 2.4, 0, TAU); g.fill();
  } else if (st === 'disco') {
    string(0, L);
    g.save();
    g.beginPath(); g.arc(0, L + 9.5, 9.5, 0, TAU); g.clip();
    tiles(g, seeded(41), -10, L, 10, L + 20, 3.4);
    g.fillStyle = rad(g, 0, L + 9.5, 1, 10, [[0, 'rgba(255,255,255,0.15)'], [1, 'rgba(0,0,0,0.55)']], -3, L + 6);
    g.fillRect(-10, L, 20, 20);
    g.restore();
    sparkle(g, -3, L + 6, 4.5, 0.9);
  }
  g.restore();
}

/** The flair that never moves: skins aside, the hat and the face. */
export function paintFlair(g: Ctx, look: Look) {
  paintFace(g, look.face);
  paintHat(g, look.hat);
}

/** The flair that moves: drawn every frame in the game, once on the bench. */
type Moving = Pick<Look, 'body' | 'hat' | 'face' | 'charm'>;
export function paintLive(g: Ctx, look: Moving, s: FlairState) {
  if (look.face.style === 'googly') {
    g.save();
    g.translate(0, FACE_Y);
    g.scale(K, K);
    for (let i = 0; i < 2; i++) {
      const x = (i ? EYE_X : -EYE_X) + s.pupils[i * 2], y = s.pupils[i * 2 + 1];
      g.fillStyle = '#111214'; g.beginPath(); g.arc(x, y, PUPIL_R, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.arc(x - 1.5, y - 1.6, 1.2, 0, TAU); g.fill();
    }
    g.restore();
  }
  if (look.hat.style === 'propeller') {
    g.save();
    g.translate(0, HAT_Y);
    g.scale(K, K);
    g.translate(0, -44);
    const k = Math.cos(s.prop), w = 30 * Math.abs(k) + 1.5;
    if (s.spin > 12) { g.fillStyle = 'rgba(255,210,63,0.22)'; g.beginPath(); g.ellipse(0, 0, 31, 4.5, 0, 0, TAU); g.fill(); }
    for (const side of [-1, 1]) {
      g.fillStyle = side * k > 0 ? '#ffd23f' : look.hat.c2 ?? '#2b6fe0';
      g.beginPath(); g.ellipse((side * w) / 2, 0, w / 2, 3.8, 0, 0, TAU); g.fill();
    }
    g.fillStyle = '#9aa1a8'; g.beginPath(); g.arc(0, 0, 2.6, 0, TAU); g.fill();
    g.restore();
  }
  paintCharm(g, look.charm, s.swing);
  if (look.body.style === 'disco') {
    const R = seeded(907);
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const x = -18 + R() * 36, y = -120 + R() * 130, ph = R() * TAU;
      sparkle(g, x, y, 6.5, Math.max(0, Math.sin(s.t * 2.7 + ph)) ** 12);
    }
    g.restore();
  }
}

/** A small picture of one part for the shop tile. */
export function paintIcon(cv: HTMLCanvasElement, c: Cosmetic) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), size = 44;
  cv.width = cv.height = size * dpr;
  const g = cv.getContext('2d')!;
  g.scale(dpr, dpr);
  const bare: Moving = { body: NONE('body'), hat: NONE('hat'), face: NONE('face'), charm: NONE('charm') };
  if (c.slot === 'body') {
    g.save();
    g.translate(size / 2, size / 2);
    const r = size / 2 - 2;
    g.fillStyle = c.c;
    g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
    paintSkin(g, c, () => { g.beginPath(); g.arc(0, 0, r, 0, TAU); }, r, -r, r, dpr * 0.6);
    g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke();
    g.restore();
    return;
  }
  g.save();
  if (c.slot === 'hat') {
    const tall = c.style === 'cone' || c.style === 'party' || c.style === 'top' || c.style === 'propeller';
    const k = c.style === 'cowboy' || c.style === 'viking' ? 0.42 : tall ? 0.5 : 0.56;
    g.translate(size / 2, size - 6);
    g.scale(k / K, k / K);
    g.translate(0, -HAT_Y);
    paintHat(g, c);
    if (c.style === 'propeller') paintLive(g, { ...bare, hat: c }, restFlair());
  } else if (c.slot === 'face') {
    g.translate(size / 2, size / 2 + (c.style === 'groucho' ? -3 : 0));
    g.scale(0.66 / K, 0.66 / K);
    g.translate(0, -FACE_Y);
    paintFace(g, c);
    if (c.style === 'googly') paintLive(g, { ...bare, face: c }, restFlair());
  } else if (c.slot === 'charm') {
    const k = c.style === 'ski' ? 0.62 : 0.8;
    g.translate(size / 2, 3);
    g.scale(k / KC, k / KC);
    g.translate(-CHARM_AT.x, -CHARM_AT.y);
    paintCharm(g, c, 0);
  }
  g.restore();
}

const NONE = (slot: 'hat' | 'face' | 'charm' | 'body'): Cosmetic => ({ id: `${slot}-icon`, slot, name: '', c: '#000', style: slot === 'body' ? undefined : 'none', cost: 0 });
