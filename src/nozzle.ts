/** The spray nozzle in the operator's hand: grey body, orange trigger, orange quick-connect. */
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
const GLOVE: [number, string][] = [[0, '#050506'], [0.3, '#1e2023'], [0.5, '#2c2f33'], [0.75, '#141517'], [1, '#020203']];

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

  // handle (mostly under the hand)
  tube(g, 60, 31, 176, 27, GREY, 10);

  // barrel, foreshortened: narrower at the far end
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.5)';
  g.shadowBlur = 14 * scale;
  g.shadowOffsetX = 6 * scale;
  g.shadowOffsetY = 10 * scale;
  tube(g, -150, 21, 70, 34, GREY, 8);
  g.restore();
  tube(g, -150, 21, 70, 34, GREY, 8);
  // moulded top rib and seam
  g.fillStyle = 'rgba(255,255,255,0.20)';
  g.beginPath(); g.moveTo(-9, -146); g.lineTo(-3, -146); g.lineTo(-6, 56); g.lineTo(-16, 56); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(8, -148); g.lineTo(12, 60); g.stroke();
  // rubber grip band
  tube(g, -96, 24.5, -52, 27.5, DARK, 3);
  g.strokeStyle = 'rgba(255,255,255,0.10)';
  g.lineWidth = 1.2;
  for (let y = -90; y < -54; y += 6) { g.beginPath(); g.moveTo(-24, y); g.lineTo(24, y); g.stroke(); }

  // pattern head: knurled bezel with an orange index mark
  tube(g, -198, 27, -146, 31, DARK, 6);
  g.strokeStyle = 'rgba(0,0,0,0.6)';
  g.lineWidth = 1.6;
  for (let k = -26; k <= 26; k += 4.4) {
    g.beginPath(); g.moveTo(k * 0.9, -194); g.lineTo(k, -150); g.stroke();
  }
  g.strokeStyle = 'rgba(255,255,255,0.14)';
  g.lineWidth = 0.8;
  for (let k = -24; k <= 6; k += 4.4) { g.beginPath(); g.moveTo(k * 0.9 + 1.4, -194); g.lineTo(k + 1.4, -150); g.stroke(); }
  g.fillStyle = '#ff7a12';
  g.beginPath(); g.roundRect(-4, -172, 8, 18, 2); g.fill();
  // front lip
  g.fillStyle = lin(g, -26, 0, 26, 0, [[0, '#1a1b1d'], [0.35, '#6c7075'], [0.5, '#4a4d51'], [1, '#0b0c0d']]);
  g.beginPath(); g.ellipse(0, -198, 26.5, 8, 0, 0, TAU); g.fill();
  g.fillStyle = '#0a0a0b';
  g.beginPath(); g.ellipse(0, -199.5, 19, 4.6, 0, 0, TAU); g.fill();

  // trigger lever, orange, squeezed by the fingers on the right
  g.save();
  g.translate(31, 14);
  g.rotate(pressed ? -0.02 : 0.2);
  g.fillStyle = lin(g, 0, 0, 30, 0, [[0, '#b84400'], [0.35, '#ff7d1a'], [0.7, '#f26200'], [1, '#8f3300']]);
  g.beginPath();
  g.moveTo(-4, -8); g.quadraticCurveTo(22, -6, 24, 26); g.lineTo(22, 150); g.quadraticCurveTo(18, 162, 6, 158); g.lineTo(2, 30); g.quadraticCurveTo(2, 10, -6, 6);
  g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,220,180,0.55)';
  g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(10, 4); g.quadraticCurveTo(16, 12, 15, 60); g.stroke();
  g.restore();

  // gloved hand: palm and thumb on the left, fingers wrapped over the trigger on the right
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = 10 * scale;
  g.shadowOffsetX = 4 * scale;
  g.shadowOffsetY = 7 * scale;
  g.fillStyle = lin(g, -70, 0, 70, 0, GLOVE);
  // back of the hand and wrist
  g.beginPath();
  g.moveTo(-40, 48);
  g.bezierCurveTo(-64, 70, -70, 120, -62, 170);
  g.bezierCurveTo(-58, 220, -70, 270, -84, 330);
  g.lineTo(30, 330);
  g.bezierCurveTo(26, 270, 40, 230, 50, 190);
  g.bezierCurveTo(58, 150, 56, 96, 40, 60);
  g.bezierCurveTo(20, 40, -20, 36, -40, 48);
  g.fill();
  g.restore();
  // fingers over the trigger
  const fx = pressed ? -3 : 0;
  for (let i = 0; i < 4; i++) {
    const y = 34 + i * 33, w = 30 - i * 1.5, len = 30 - i * 3 + fx;
    g.fillStyle = lin(g, 0, y - 15, 0, y + 17, [[0, '#3a3d41'], [0.3, '#1d1f22'], [1, '#040405']]);
    g.beginPath();
    g.roundRect(26, y - 14, len + 22, w, 14);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.20)';
    g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(36, y - 8.5); g.quadraticCurveTo(52 + len * 0.5, y - 11, 60 + len * 0.6, y - 5); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.6)';
    g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(52 + len * 0.2, y - 12); g.lineTo(52 + len * 0.2, y - 3); g.stroke();
  }
  // thumb along the left of the barrel
  g.fillStyle = lin(g, -66, 0, -24, 0, [[0, '#060607'], [0.45, '#2e3135'], [1, '#0d0e10']]);
  g.beginPath();
  g.moveTo(-56, 96);
  g.bezierCurveTo(-64, 60, -54, 10, -44, -20);
  g.bezierCurveTo(-38, -34, -22, -30, -24, -12);
  g.bezierCurveTo(-28, 20, -26, 60, -22, 96);
  g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.22)';
  g.lineWidth = 2.4;
  g.beginPath(); g.moveTo(-46, 44); g.quadraticCurveTo(-44, 6, -37, -16); g.stroke();
  // nitrile sheen and creases on the back of the hand
  g.strokeStyle = 'rgba(255,255,255,0.13)';
  g.lineWidth = 7;
  g.beginPath(); g.moveTo(-34, 86); g.bezierCurveTo(-44, 130, -36, 190, -48, 250); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.07)';
  g.lineWidth = 14;
  g.beginPath(); g.moveTo(10, 100); g.bezierCurveTo(6, 150, 4, 200, -6, 260); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.5)';
  g.lineWidth = 1.2;
  for (const y of [208, 216, 226]) { g.beginPath(); g.moveTo(-58, y); g.quadraticCurveTo(-10, y + 10, 42, y - 2); g.stroke(); }
  // rolled cuff
  g.fillStyle = lin(g, 0, 286, 0, 306, [[0, '#2c2f33'], [0.5, '#101113'], [1, '#000']]);
  g.beginPath(); g.moveTo(-78, 290); g.quadraticCurveTo(-24, 304, 30, 288); g.lineTo(30, 300); g.quadraticCurveTo(-24, 316, -80, 302); g.closePath(); g.fill();
  return c;
}
