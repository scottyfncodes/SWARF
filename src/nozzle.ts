/** The pistol-grip spray nozzle in the operator's hand: grey body, orange trigger, orange quick-connect. */
import { TAU } from './util';

type Ctx = CanvasRenderingContext2D;
export const NOZ = { w: 300, h: 560, px: 150, py: 250, tip: 212 }; // sprite size, pivot, pivot-to-tip

const lin = (g: Ctx, x0: number, y0: number, x1: number, y1: number, stops: [number, string][]) => {
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
};

/** Tapered tube from (y0, half-width w0) to (y1, half-width w1), lit like a cylinder. */
function tube(g: Ctx, y0: number, w0: number, y1: number, w1: number, stops: [number, string][], r = 4) {
  const wm = Math.max(w0, w1);
  g.fillStyle = lin(g, -wm, 0, wm, 0, stops);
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
  g.fill();
}

const GREY: [number, string][] = [[0, '#3f4347'], [0.16, '#7d8288'], [0.36, '#c9cdd1'], [0.5, '#a6abb0'], [0.78, '#6a6f75'], [1, '#2e3135']];
const DARK: [number, string][] = [[0, '#0e0f10'], [0.2, '#3a3c3f'], [0.38, '#5e6165'], [0.55, '#33363a'], [1, '#08090a']];
const ORANGE: [number, string][] = [[0, '#8f3300'], [0.2, '#f26a00'], [0.4, '#ff9a3a'], [0.6, '#f06000'], [1, '#7a2a00']];
const SKIN: [number, string][] = [[0, '#9a5d41'], [0.22, '#d9a07d'], [0.5, '#f0c6a8'], [0.78, '#d39876'], [1, '#93573c']];

export function paintNozzle(scale: number, pressed: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = NOZ.w * scale;
  c.height = NOZ.h * scale;
  const g = c.getContext('2d')!;
  g.scale(scale, scale);
  g.translate(NOZ.px, NOZ.py);
  g.lineJoin = 'round';
  g.lineCap = 'round';

  // garden hose trailing back toward the operator
  g.save();
  g.strokeStyle = '#143d1f';
  g.lineWidth = 50;
  g.beginPath(); g.moveTo(20, 236); g.bezierCurveTo(26, 290, 60, 330, 120, 420); g.stroke();
  g.strokeStyle = '#1f6b34';
  g.lineWidth = 44;
  g.stroke();
  g.strokeStyle = 'rgba(140,220,150,0.35)';
  g.lineWidth = 9;
  g.beginPath(); g.moveTo(8, 236); g.bezierCurveTo(14, 290, 46, 330, 104, 420); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.25)';
  g.lineWidth = 1.5;
  for (let i = 0; i < 9; i++) { const y = 250 + i * 20, x = 22 + i * i * 1.25; g.beginPath(); g.moveTo(x - 22, y + 4); g.lineTo(x + 22, y - 6); g.stroke(); }
  g.restore();

  // quick-connect: orange collar, grey ferrule
  g.save();
  g.translate(18, 196);
  g.rotate(-0.06);
  tube(g, 26, 25, 52, 27, GREY, 3);
  tube(g, -22, 28, 30, 31, ORANGE, 5);
  g.strokeStyle = 'rgba(90,30,0,0.55)';
  g.lineWidth = 2;
  for (let k = -22; k <= 24; k += 7.5) { g.beginPath(); g.moveTo(k, -18); g.lineTo(k * 1.07, 26); g.stroke(); }
  g.fillStyle = 'rgba(255,255,255,0.25)';
  g.fillRect(-30, -22, 60, 2);
  tube(g, -34, 22, -20, 24, GREY, 3);
  g.restore();

  // pistol grip, foreshortened toward the viewer: dark rubber overmould (mostly under the hand)
  tube(g, 44, 30, 190, 33, DARK, 12);

  // barrel, foreshortened: narrower at the far end
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.5)';
  g.shadowBlur = 14 * scale;
  g.shadowOffsetX = 6 * scale;
  g.shadowOffsetY = 10 * scale;
  tube(g, -130, 22, 30, 33, GREY, 8);
  g.restore();
  tube(g, -130, 22, 30, 33, GREY, 8);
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

  // rear housing: rounded grey shell with a dark rubber saddle either side
  g.fillStyle = lin(g, -37, 0, 37, 0, GREY);
  g.beginPath(); g.roundRect(-37, -4, 74, 86, [22, 22, 30, 30]); g.fill();
  g.fillStyle = lin(g, -37, 0, 37, 0, DARK);
  g.beginPath(); g.moveTo(-37, 30); g.quadraticCurveTo(-20, 36, -19, 82); g.lineTo(-30, 80); g.quadraticCurveTo(-37, 70, -37, 54); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(37, 30); g.quadraticCurveTo(20, 36, 19, 82); g.lineTo(30, 80); g.quadraticCurveTo(37, 70, 37, 54); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.28)';
  g.lineWidth = 2;
  g.beginPath(); g.moveTo(-22, 2); g.quadraticCurveTo(-27, 12, -27, 28); g.stroke();

  // orange adjusting ring behind the head
  tube(g, -154, 24.5, -128, 25.5, ORANGE, 3);
  g.strokeStyle = 'rgba(90,30,0,0.5)';
  g.lineWidth = 1.6;
  for (let k = -22; k <= 22; k += 6.3) { g.beginPath(); g.moveTo(k * 0.97, -152); g.lineTo(k, -130); g.stroke(); }
  g.fillStyle = 'rgba(255,255,255,0.3)';
  g.fillRect(-24, -153, 48, 1.6);

  // pattern head: black knurled bezel with an orange index mark
  tube(g, -200, 25, -152, 28, DARK, 6);
  g.strokeStyle = 'rgba(0,0,0,0.6)';
  g.lineWidth = 1.6;
  for (let k = -24; k <= 24; k += 4.4) {
    g.beginPath(); g.moveTo(k * 0.9, -196); g.lineTo(k, -156); g.stroke();
  }
  g.strokeStyle = 'rgba(255,255,255,0.14)';
  g.lineWidth = 0.8;
  for (let k = -22; k <= 6; k += 4.4) { g.beginPath(); g.moveTo(k * 0.9 + 1.4, -196); g.lineTo(k + 1.4, -156); g.stroke(); }
  g.fillStyle = '#ff7a12';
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
  g.fillStyle = lin(g, -15, 0, 15, 0, pressed ? [[0, '#7a2a00'], [0.3, '#e86000'], [0.6, '#d85600'], [1, '#6a2400']] : ORANGE);
  g.beginPath(); g.roundRect(-15, -18, 30, 56, 10); g.fill();
  g.strokeStyle = 'rgba(255,225,190,0.6)';
  g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(-7, -11); g.quadraticCurveTo(-9, 6, -8, 28); g.stroke();
  g.strokeStyle = 'rgba(90,30,0,0.45)';
  g.lineWidth = 1.4;
  for (const y of [-4, 3, 10, 17, 24]) { g.beginPath(); g.moveTo(-2, y); g.lineTo(10, y); g.stroke(); }
  g.restore();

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
  return c;
}
