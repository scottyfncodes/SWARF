/**
 * The pistol-grip spray nozzle in the operator's hand. Stock: grey body, orange
 * trigger, orange quick-connect. Every visible part takes its colour and finish
 * from the equipped Look; the stock look paints exactly as it always has.
 */
import { FlairState, paintFlair, paintLive, paintSkin, restFlair } from './flair';
import { Stops, lin, lit, rgb, tone } from './paint';
import type { Cosmetic, Finish, Look } from './progress';
import { TAU } from './util';

export { lit };
type Ctx = CanvasRenderingContext2D;
export const NOZ = { w: 300, h: 560, px: 150, py: 250, tip: 212 }; // sprite size, pivot, pivot-to-tip

/** Tapered tube from (y0, half-width w0) to (y1, half-width w1), lit like a cylinder. */
function tube(g: Ctx, y0: number, w0: number, y1: number, w1: number, stops: [number, string][], r = 4) {
  const wm = Math.max(w0, w1);
  g.fillStyle = lin(g, -wm, 0, wm, 0, stops);
  tubePath(g, y0, w0, y1, w1, r);
  g.fill();
}
function tubePath(g: Ctx, y0: number, w0: number, y1: number, w1: number, r = 4) {
  g.beginPath();
  g.moveTo(-w0 + r, y0);
  g.lineTo(w0 - r, y0);
  g.quadraticCurveTo(w0, y0, w0, y0 + r);
  g.lineTo(w1, y1 - r);
  g.quadraticCurveTo(w1, y1, w1 - r, y1);
  g.lineTo(-w1 + r, y1);
  g.quadraticCurveTo(-w1, y1, -w1, y1 - r);
  g.lineTo(-w0, y0 + r);
  g.quadraticCurveTo(-w0, y0, -w0 + r, y0);
}

const GREY: [number, string][] = [[0, '#3f4347'], [0.16, '#7d8288'], [0.36, '#c9cdd1'], [0.5, '#a6abb0'], [0.78, '#6a6f75'], [1, '#2e3135']];
const DARK: [number, string][] = [[0, '#0e0f10'], [0.2, '#3a3c3f'], [0.38, '#5e6165'], [0.55, '#33363a'], [1, '#08090a']];
const ORANGE: [number, string][] = [[0, '#8f3300'], [0.2, '#f26a00'], [0.4, '#ff9a3a'], [0.6, '#f06000'], [1, '#7a2a00']];
const SKIN: [number, string][] = [[0, '#9a5d41'], [0.22, '#d9a07d'], [0.5, '#f0c6a8'], [0.78, '#d39876'], [1, '#93573c']];

// ---------------------------------------------------------------- colour
const isStock = (c: Cosmetic) => c.id.endsWith('-stock');
const bodyStops = (c: Cosmetic) => (isStock(c) ? GREY : lit(c.c, c.finish));
const accentStops = (c: Cosmetic, pressed = false): Stops =>
  isStock(c) ? (pressed ? [[0, '#7a2a00'], [0.3, '#e86000'], [0.6, '#d85600'], [1, '#6a2400']] : ORANGE) : pressed ? lit(tone(c.c, 0.85), c.finish === 'chrome' ? 'metal' : c.finish) : lit(c.c, c.finish);

/** Hose colours for the sprite and the supply run drawn by the renderer. */
export function hosePaint(h: Cosmetic) {
  if (isStock(h)) return { edge: '#143d1f', body: '#1f6b34', hi: 'rgba(140,220,150,0.35)', rib: 'rgba(0,0,0,0.25)', style: 'garden' };
  const [r, g, b] = rgb(h.c);
  const hi = h.style === 'smooth' ? 'rgba(255,255,255,0.32)' : `rgba(${Math.min(255, r + 120)},${Math.min(255, g + 120)},${Math.min(255, b + 120)},0.4)`;
  return { edge: tone(h.c, 0.55), body: h.style === 'braid' ? `rgba(${r},${g},${b},0.85)` : h.c, hi, rib: h.style === 'steel' ? 'rgba(40,44,48,0.55)' : h.style === 'braid' ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.25)', style: h.style ?? 'garden' };
}

/** The hose run in the sprite, from the quick-connect back toward the operator. */
function paintHose(g: Ctx, h: Cosmetic) {
  const p = hosePaint(h);
  const path = () => { g.beginPath(); g.moveTo(20, 236); g.bezierCurveTo(26, 290, 60, 330, 120, 420); };
  g.save();
  g.strokeStyle = p.edge; g.lineWidth = 50; path(); g.stroke();
  g.strokeStyle = p.body; g.lineWidth = 44; g.stroke();
  if (p.style === 'braid' || p.style === 'steel') {
    // woven reinforcement: two crossing sets of fine wraps
    g.save(); g.clip();
    g.lineWidth = 1.3;
    for (let i = 0; i < 26; i++) {
      const y = 232 + i * 7.5, x = 22 + ((y - 236) / 184) ** 2 * 98;
      g.strokeStyle = p.rib;
      g.beginPath(); g.moveTo(x - 26, y + 9); g.lineTo(x + 26, y - 9); g.stroke();
      g.strokeStyle = 'rgba(0,0,0,0.22)';
      g.beginPath(); g.moveTo(x - 26, y - 9); g.lineTo(x + 26, y + 9); g.stroke();
    }
    g.restore();
  }
  g.strokeStyle = p.hi; g.lineWidth = 9;
  g.beginPath(); g.moveTo(8, 236); g.bezierCurveTo(14, 290, 46, 330, 104, 420); g.stroke();
  if (p.style === 'garden') {
    g.strokeStyle = p.rib; g.lineWidth = 1.5;
    for (let i = 0; i < 9; i++) { const y = 250 + i * 20, x = 22 + i * i * 1.25; g.beginPath(); g.moveTo(x - 22, y + 4); g.lineTo(x + 22, y - 6); g.stroke(); }
  }
  g.restore();
}

/** Clip region and wrap shading for anything printed on the barrel. */
function barrelPath(g: Ctx) {
  g.beginPath();
  g.moveTo(-22, -130); g.lineTo(22, -130); g.lineTo(33, 30); g.lineTo(-33, 30); g.closePath();
}

function paintDecal(g: Ctx, d: Cosmetic) {
  if (d.style === 'none') return;
  g.save();
  barrelPath(g);
  g.clip();
  if (d.style === 'stencil') {
    g.save();
    g.translate(2, -52); g.rotate(-Math.PI / 2);
    g.font = '15px "Saira Stencil One", "Barlow Condensed", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(0,0,0,0.78)';
    g.fillText('SWARF', 0, 0);
    g.restore();
  } else if (d.style === 'hazard') {
    g.save();
    g.beginPath(); g.rect(-40, -24, 80, 22); g.clip();
    g.fillStyle = d.c; g.fillRect(-40, -24, 80, 22);
    g.fillStyle = d.c2 ?? '#111';
    for (let x = -60; x < 50; x += 12) { g.beginPath(); g.moveTo(x, -2); g.lineTo(x + 6, -2); g.lineTo(x + 22, -24); g.lineTo(x + 16, -24); g.closePath(); g.fill(); }
    g.restore();
  } else if (d.style === 'checker') {
    const sz = 6.5;
    for (let r = 0; r < 2; r++)
      for (let x = -36; x < 36; x += sz) {
        g.fillStyle = ((Math.round(x / sz) + r) & 1) ? d.c : (d.c2 ?? '#fff');
        g.fillRect(x, -14 + r * sz, sz, sz);
      }
  } else if (d.style === 'pin') {
    g.strokeStyle = d.c; g.lineWidth = 1.6;
    for (const sd of [-1, 1]) {
      g.beginPath(); g.moveTo(sd * 13, -118); g.lineTo(sd * 19, 8); g.stroke();
      g.beginPath(); g.moveTo(sd * 16, -118); g.quadraticCurveTo(sd * 15, -124, sd * 9, -124); g.stroke();
    }
    g.lineWidth = 0.9;
    g.beginPath(); g.moveTo(-6, -44); g.quadraticCurveTo(0, -52, 6, -44); g.quadraticCurveTo(0, -36, -6, -44); g.stroke();
  } else if (d.style === 'flake') {
    g.save();
    g.translate(0, -26);
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 3.2;
    const arm = () => { for (let k = 0; k < 6; k++) { g.save(); g.rotate((k * TAU) / 6); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -11); g.moveTo(0, -6); g.lineTo(-3.5, -9); g.moveTo(0, -6); g.lineTo(3.5, -9); g.stroke(); g.restore(); } };
    arm();
    g.strokeStyle = d.c; g.lineWidth = 1.8;
    arm();
    g.restore();
  } else if (d.style === 'flames') {
    // hot-rod licks running from the housing up the barrel toward the head, red-tipped with a yellow core
    const licks: [number, number, number][] = [[-27, 50, 7], [-15, 84, -7], [-2, 64, 6], [11, 100, -8], [24, 70, 7], [34, 46, -5]];
    const flame = (k: number, y0: number) => {
      g.beginPath();
      g.moveTo(-42, 12); g.lineTo(-42, y0);
      licks.forEach(([x, len, curl], i) => {
        const next = licks[i + 1]?.[0] ?? 44, vx = (x + next) / 2, L = len * k;
        g.quadraticCurveTo(x - 7 * k, y0 - L * 0.55, x + curl, y0 - L);
        g.quadraticCurveTo(x + 6 * k, y0 - L * 0.4, vx, y0 - 3);
      });
      g.lineTo(44, 12); g.closePath();
    };
    const gr = g.createLinearGradient(0, 4, 0, -104);
    gr.addColorStop(0, d.c2 ?? '#ffe14a'); gr.addColorStop(0.4, d.c); gr.addColorStop(1, '#c8200e');
    flame(1, -4);
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(20,8,0,0.6)'; g.lineWidth = 1.3; g.stroke();
    flame(0.5, -2);
    g.fillStyle = d.c2 ?? '#ffe14a'; g.fill();
  } else if (d.style === 'tag') {
    g.save();
    g.translate(0, -26);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.arc(0.8, 1.2, 12, 0, TAU); g.fill();
    g.fillStyle = d.c; g.beginPath(); g.arc(0, 0, 12, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1; g.beginPath(); g.arc(0, 0, 9.5, 0, TAU); g.stroke();
    g.fillStyle = '#111';
    g.font = '600 8px "Barlow Condensed", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('QC', 0, -2.5);
    g.font = '600 5px "Barlow Condensed", sans-serif';
    g.fillText('PASSED', 0, 4);
    g.restore();
  }
  // wrap: the print follows the curve of the barrel
  g.fillStyle = lin(g, -33, 0, 33, 0, [[0, 'rgba(0,0,0,0.5)'], [0.25, 'rgba(0,0,0,0.08)'], [0.38, 'rgba(255,255,255,0.12)'], [0.55, 'rgba(0,0,0,0)'], [0.85, 'rgba(0,0,0,0.25)'], [1, 'rgba(0,0,0,0.55)']]);
  g.globalCompositeOperation = 'source-atop';
  g.fillRect(-40, -140, 80, 180);
  g.restore();
}

/** Pistol grip surface: under the hand in play, on show on the bench. */
function paintGrip(g: Ctx, grip: Cosmetic) {
  if (isStock(grip)) { tube(g, 44, 30, 190, 33, DARK, 12); return; }
  const f: Finish = grip.style === 'leather' ? 'satin' : 'matte';
  tube(g, 44, 30, 190, 33, lit(grip.c, f), 12);
  g.save();
  g.beginPath(); g.roundRect(-33, 44, 66, 146, 12); g.clip();
  if (grip.style === 'tape') {
    for (let y = 30; y < 200; y += 9) {
      g.strokeStyle = 'rgba(0,0,0,0.32)'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(-34, y + 10); g.lineTo(34, y); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(-34, y + 11.4); g.lineTo(34, y + 1.4); g.stroke();
    }
  } else if (grip.style === 'stipple') {
    g.fillStyle = 'rgba(0,0,0,0.28)';
    for (let y = 48; y < 190; y += 5) for (let x = -30 + ((y / 5) & 1) * 2.5; x < 32; x += 5) { g.beginPath(); g.arc(x, y, 1.1, 0, TAU); g.fill(); }
  } else if (grip.style === 'leather') {
    g.setLineDash([3, 3]);
    g.strokeStyle = 'rgba(240,210,160,0.65)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(-1, 46); g.lineTo(-1, 188); g.stroke();
    g.setLineDash([]);
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(2, 46); g.lineTo(2, 188); g.stroke();
  }
  g.restore();
}

function paintHead(g: Ctx, head: Cosmetic) {
  const st = head.style;
  const stops: Stops = st === 'knurl' && isStock(head) ? DARK : st === 'bumper' ? lit(head.c, 'matte') : st === 'mirror' ? lit(head.c, 'chrome') : st === 'steel' ? lit(head.c, 'metal') : lit(head.c, 'satin');
  tube(g, -200, 25, -152, 28, stops, 6);
  if (st === 'bumper') {
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2.2;
    for (const y of [-190, -180, -170, -160]) { g.beginPath(); g.moveTo(-26, y); g.lineTo(26, y); g.stroke(); }
  } else {
    const fine = st !== 'knurl';
    g.strokeStyle = fine ? 'rgba(0,0,0,0.3)' : 'rgba(0,0,0,0.6)';
    g.lineWidth = fine ? 1 : 1.6;
    for (let k = -24; k <= 24; k += fine ? 3.2 : 4.4) { g.beginPath(); g.moveTo(k * 0.9, -196); g.lineTo(k, -156); g.stroke(); }
    g.strokeStyle = fine ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.14)';
    g.lineWidth = 0.8;
    for (let k = -22; k <= 6; k += fine ? 3.2 : 4.4) { g.beginPath(); g.moveTo(k * 0.9 + 1.4, -196); g.lineTo(k + 1.4, -156); g.stroke(); }
  }
}

/** `live`: draw the moving flair in this state; null leaves it to the renderer. */
export interface PaintOpts { look: Look; hand?: boolean; live?: FlairState | null }

export function paintNozzle(scale: number, pressed: boolean, opts: PaintOpts): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = NOZ.w * scale;
  c.height = NOZ.h * scale;
  const g = c.getContext('2d')!;
  g.scale(scale, scale);
  g.translate(NOZ.px, NOZ.py);
  drawNozzle(g, scale, pressed, { ...opts, live: null });
  return c;
}

/** Paint the sprayer at the current transform (pivot at the origin, tip up). */
export function drawNozzle(g: Ctx, scale: number, pressed: boolean, { look, hand = true, live = restFlair() }: PaintOpts) {
  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const BODY = bodyStops(look.body), ACC = accentStops(look.accent);

  // hose trailing back toward the operator
  paintHose(g, look.hose);

  // quick-connect: orange collar, grey ferrule
  g.save();
  g.translate(18, 196);
  g.rotate(-0.06);
  tube(g, 26, 25, 52, 27, GREY, 3);
  tube(g, -22, 28, 30, 31, ACC, 5);
  g.strokeStyle = isStock(look.accent) ? 'rgba(90,30,0,0.55)' : 'rgba(0,0,0,0.4)';
  g.lineWidth = 2;
  for (let k = -22; k <= 24; k += 7.5) { g.beginPath(); g.moveTo(k, -18); g.lineTo(k * 1.07, 26); g.stroke(); }
  g.fillStyle = 'rgba(255,255,255,0.25)';
  g.fillRect(-30, -22, 60, 2);
  tube(g, -34, 22, -20, 24, GREY, 3);
  g.restore();

  // pistol grip, foreshortened toward the viewer: dark rubber overmould (mostly under the hand)
  paintGrip(g, look.grip);

  // barrel, foreshortened: narrower at the far end
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.5)';
  g.shadowBlur = 14 * scale;
  g.shadowOffsetX = 6 * scale;
  g.shadowOffsetY = 10 * scale;
  tube(g, -130, 22, 30, 33, BODY, 8);
  g.restore();
  tube(g, -130, 22, 30, 33, BODY, 8);
  paintSkin(g, look.body, () => tubePath(g, -130, 22, 30, 33, 8), 33, -131, 31, scale);
  // moulded top rib and parting seam
  g.fillStyle = 'rgba(255,255,255,0.20)';
  g.beginPath(); g.moveTo(-9, -126); g.lineTo(-3, -126); g.lineTo(-6, 16); g.lineTo(-16, 16); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(8, -128); g.lineTo(12, 20); g.stroke();
  // embossed maker's panel
  g.strokeStyle = 'rgba(0,0,0,0.28)';
  g.lineWidth = 1;
  g.beginPath(); g.roundRect(-13, -92, 20, 36, 5); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.3)';
  g.beginPath(); g.roundRect(-12.2, -91, 20, 36, 5); g.stroke();
  paintDecal(g, look.decal);

  // rear housing: rounded grey shell with a dark rubber saddle either side
  g.fillStyle = lin(g, -37, 0, 37, 0, BODY);
  g.beginPath(); g.roundRect(-37, -4, 74, 86, [22, 22, 30, 30]); g.fill();
  paintSkin(g, look.body, () => { g.beginPath(); g.roundRect(-37, -4, 74, 86, [22, 22, 30, 30]); }, 37, -5, 83, scale, 1);
  g.fillStyle = lin(g, -37, 0, 37, 0, isStock(look.grip) ? DARK : lit(look.grip.c, look.grip.style === 'leather' ? 'satin' : 'matte'));
  g.beginPath(); g.moveTo(-37, 30); g.quadraticCurveTo(-20, 36, -19, 82); g.lineTo(-30, 80); g.quadraticCurveTo(-37, 70, -37, 54); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(37, 30); g.quadraticCurveTo(20, 36, 19, 82); g.lineTo(30, 80); g.quadraticCurveTo(37, 70, 37, 54); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.28)';
  g.lineWidth = 2;
  g.beginPath(); g.moveTo(-22, 2); g.quadraticCurveTo(-27, 12, -27, 28); g.stroke();

  // orange adjusting ring behind the head
  tube(g, -154, 24.5, -128, 25.5, ACC, 3);
  g.strokeStyle = isStock(look.accent) ? 'rgba(90,30,0,0.5)' : 'rgba(0,0,0,0.35)';
  g.lineWidth = 1.6;
  for (let k = -22; k <= 22; k += 6.3) { g.beginPath(); g.moveTo(k * 0.97, -152); g.lineTo(k, -130); g.stroke(); }
  g.fillStyle = 'rgba(255,255,255,0.3)';
  g.fillRect(-24, -153, 48, 1.6);

  // pattern head: black knurled bezel with an orange index mark
  paintHead(g, look.head);
  g.fillStyle = isStock(look.accent) ? '#ff7a12' : look.accent.c;
  g.beginPath(); g.roundRect(-3.5, -176, 7, 15, 2); g.fill();
  // front lip
  g.fillStyle = lin(g, -25, 0, 25, 0, [[0, '#1a1b1d'], [0.35, '#6c7075'], [0.5, '#4a4d51'], [1, '#0b0c0d']]);
  g.beginPath(); g.ellipse(0, -200, 24.5, 7.5, 0, 0, TAU); g.fill();
  g.fillStyle = '#0a0a0b';
  g.beginPath(); g.ellipse(0, -201.5, 17.5, 4.4, 0, 0, TAU); g.fill();

  // orange trigger tab on top of the rear housing, under the thumb
  g.save();
  g.translate(2, pressed ? 44 : 38);
  g.fillStyle = 'rgba(0,0,0,0.4)';
  g.beginPath(); g.roundRect(-13, -15, 30, 56, 10); g.fill();
  g.fillStyle = lin(g, -15, 0, 15, 0, accentStops(look.accent, pressed));
  g.beginPath(); g.roundRect(-15, -18, 30, 56, 10); g.fill();
  g.strokeStyle = isStock(look.accent) ? 'rgba(255,225,190,0.6)' : 'rgba(255,255,255,0.4)';
  g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(-7, -11); g.quadraticCurveTo(-9, 6, -8, 28); g.stroke();
  g.strokeStyle = isStock(look.accent) ? 'rgba(90,30,0,0.45)' : 'rgba(0,0,0,0.35)';
  g.lineWidth = 1.4;
  for (const y of [-4, 3, 10, 17, 24]) { g.beginPath(); g.moveTo(-2, y); g.lineTo(10, y); g.stroke(); }
  g.restore();
  paintFlair(g, look);
  if (!hand) { if (live) paintLive(g, look, live); g.restore(); return; }

  // bare hand: palm and thumb on the left, fingers wrapped round the grip on the right
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = 10 * scale;
  g.shadowOffsetX = 4 * scale;
  g.shadowOffsetY = 7 * scale;
  g.fillStyle = lin(g, -78, 0, 58, 0, SKIN);
  // back of the hand and wrist
  g.beginPath();
  g.moveTo(-40, 62);
  g.bezierCurveTo(-64, 80, -70, 124, -62, 170);
  g.bezierCurveTo(-58, 220, -70, 262, -80, 300);
  g.lineTo(34, 300);
  g.bezierCurveTo(28, 262, 40, 230, 50, 190);
  g.bezierCurveTo(58, 150, 56, 104, 40, 74);
  g.bezierCurveTo(20, 56, -20, 52, -40, 62);
  g.fill();
  g.restore();
  // fingers round the grip
  const fx = pressed ? -3 : 0;
  for (let i = 0; i < 4; i++) {
    const y = 74 + i * 31, w = 29 - i * 1.5, len = 26 - i * 3 + fx;
    g.fillStyle = lin(g, 0, y - 15, 0, y + 16, [[0, '#f4d0b5'], [0.35, '#dfa987'], [0.8, '#b87a5b'], [1, '#8f563c']]);
    g.beginPath();
    g.roundRect(22, y - 14, len + 24, w, 14);
    g.fill();
    g.strokeStyle = 'rgba(255,240,228,0.45)';
    g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(32, y - 9); g.quadraticCurveTo(38 + len * 0.4, y - 11.5, 36 + len * 0.8, y - 6.5); g.stroke();
    // knuckle creases
    g.strokeStyle = 'rgba(122,62,40,0.5)';
    g.lineWidth = 1;
    const kx = 48 + len * 0.2;
    g.beginPath(); g.moveTo(kx, y - 12); g.quadraticCurveTo(kx + 2, y - 7, kx, y - 2); g.stroke();
    g.beginPath(); g.moveTo(kx + 3.5, y - 11); g.quadraticCurveTo(kx + 5, y - 7, kx + 3.5, y - 3); g.stroke();
    // the gap between fingers
    g.strokeStyle = 'rgba(96,44,28,0.55)';
    g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(26, y + w - 14.5); g.lineTo(len + 38, y + w - 14.5); g.stroke();
  }
  // thumb along the left of the housing, resting by the trigger tab
  g.fillStyle = lin(g, -68, 0, -22, 0, [[0, '#9c5f43'], [0.4, '#e6b594'], [0.7, '#f2cbb0'], [1, '#c48a69']]);
  g.beginPath();
  g.moveTo(-58, 110);
  g.bezierCurveTo(-66, 74, -56, 28, -46, 0);
  g.bezierCurveTo(-40, -15, -22, -11, -24, 8);
  g.bezierCurveTo(-28, 36, -26, 74, -22, 110);
  g.closePath(); g.fill();
  // nail
  g.fillStyle = 'rgba(250,226,214,0.85)';
  g.beginPath(); g.ellipse(-34.5, 6, 7.2, 9.5, 0.16, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(150,90,70,0.5)';
  g.lineWidth = 0.9;
  g.beginPath(); g.ellipse(-34.5, 6, 7.2, 9.5, 0.16, 0, TAU); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.lineWidth = 1.4;
  g.beginPath(); g.moveTo(-37.5, 0); g.quadraticCurveTo(-38.5, 6, -37, 11); g.stroke();
  // thumb joint creases
  g.strokeStyle = 'rgba(122,62,40,0.4)';
  g.lineWidth = 1;
  for (const y of [30, 34]) { g.beginPath(); g.moveTo(-49, y); g.quadraticCurveTo(-38, y + 3, -27, y); g.stroke(); }
  // soft modelling on the back of the hand: tendons and knuckle shadow
  g.strokeStyle = 'rgba(255,236,222,0.22)';
  g.lineWidth = 9;
  g.lineCap = 'round';
  g.beginPath(); g.moveTo(-32, 100); g.bezierCurveTo(-42, 140, -36, 190, -46, 250); g.stroke();
  g.strokeStyle = 'rgba(140,78,54,0.16)';
  g.lineWidth = 12;
  g.beginPath(); g.moveTo(14, 112); g.bezierCurveTo(8, 160, 6, 204, -4, 256); g.stroke();
  g.strokeStyle = 'rgba(122,62,40,0.3)';
  g.lineWidth = 1;
  for (const y of [222, 229]) { g.beginPath(); g.moveTo(-56, y); g.quadraticCurveTo(-10, y + 9, 40, y - 2); g.stroke(); }
  // sleeve cuff: charcoal shop fleece
  g.fillStyle = lin(g, -86, 0, 40, 0, [[0, '#101214'], [0.35, '#3a3f45'], [0.6, '#2a2e33'], [1, '#0b0c0e']]);
  g.beginPath(); g.moveTo(-82, 262); g.quadraticCurveTo(-24, 278, 38, 260); g.lineTo(40, 312); g.lineTo(-92, 312); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.09)';
  g.lineWidth = 1;
  for (let k = -76; k < 36; k += 5) { g.beginPath(); g.moveTo(k, 268 + Math.sin((k + 80) / 38) * 5); g.lineTo(k - 1.5, 284 + Math.sin((k + 80) / 38) * 5); g.stroke(); }
  g.strokeStyle = 'rgba(0,0,0,0.5)';
  g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(-84, 286); g.quadraticCurveTo(-24, 302, 39, 284); g.stroke();
  if (live) paintLive(g, look, live);
  g.restore();
}
