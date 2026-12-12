/** Per-frame compositing: art, grime mask, water, wet look, debris, spray, nozzle, inspection. */
import { APRON, Art, LID, TAPE, UPPER, paintBelt, paintHoseGloss } from './art';
import { CELL, DISC, DN, DZ, FC, FH, FW, GH, GW, H, HOUSE, OUTLET, Up, W, MOTOR } from './geom';
import { FlairState, paintLive, restFlair, stepFlair } from './flair';
import { NOZ, hosePaint, paintNozzle } from './nozzle';
import type { Look } from './progress';
import { JET, FLAT, SHOWER, MIST, CURL, RET, Sim, GRIT } from './sim';
import { TAU, clamp, hash, lerp } from './util';

type Ctx = CanvasRenderingContext2D;

export interface NozzleState {
  gx: number; gy: number; angle: number; scale: number;
  tipX: number; tipY: number; tx: number; ty: number;
  firing: boolean; pattern: number; visible: number;
  pressure: number; // trigger squeeze 0..1
  reticle: number; // 0..1, shown when aim is not under the pointer (two-thumb touch)
}
export interface Inspect {
  t: number; // seconds since the lights went down
  beamX: number; beamY: number; dark: number; found: number;
}
export interface Frame {
  sim: Sim | null;
  lid: number; // 0 closed .. 1 open
  nozzle: NozzleState;
  inspect: Inspect | null;
  blackout: number; // 0..1
  time: number;
  dt: number;
}

interface Drop { x0: number; y0: number; x1: number; y1: number; t: number; life: number; w: number; a: number }
interface Splash { x: number; y: number; vx: number; vy: number; t: number; life: number; r: number; kind: number }

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
}

export class Renderer {
  cv: HTMLCanvasElement;
  g: Ctx;
  art!: Art;
  /** the whole scene fitted between the top bar and the bottom of the screen */
  fit = 1; ox = 0; oy = 0; dpr = 1; quality = 1;
  /** camera on top of that: zoom, and the world point at the middle of the fitted scene */
  zoom = 1; cx = W / 2; cy = H / 2;
  /** world to screen: screen = t + world * scale */
  scale = 1; tx = 0; ty = 0;
  vw = 1; vh = 1;
  /** screen space kept clear for the top bar and the home indicator */
  inset = { top: 0, bottom: 0 };
  private apronP: CanvasPattern | null = null;
  private tapeP: CanvasPattern | null = null;
  private grimeC: HTMLCanvasElement; private grimeG: Ctx; private grimeI: ImageData; private grime32: Uint32Array;
  private upC: HTMLCanvasElement; private upG: Ctx; private upI: ImageData; private up32: Uint32Array;
  private discGC: HTMLCanvasElement; private discGG: Ctx; private discI: ImageData; private disc32: Uint32Array;
  private discC!: HTMLCanvasElement; private discCG!: Ctx;
  private waterC: HTMLCanvasElement; private waterG: Ctx; private waterI: ImageData; private water32: Uint32Array;
  private maskC: HTMLCanvasElement; private maskG: Ctx; private maskI: ImageData; private mask32: Uint32Array;
  private wetC!: HTMLCanvasElement; private wetG!: Ctx;
  private noz: HTMLCanvasElement[] = [];
  private look: Look | null = null;
  private hoseP: ReturnType<typeof hosePaint> | null = null;
  /** googly pupils, propeller and charm: they wobble with the sprayer */
  private flair: FlairState = restFlair();
  private fv = { x: 0, y: 0, px: NaN, py: 0 };
  /** raking light sweep, seconds since it was switched on (Infinity when off) */
  rakeT = Infinity;
  private resC: HTMLCanvasElement | null = null;
  private outC: HTMLCanvasElement; private outG: Ctx; // inspection outlines
  private revC: HTMLCanvasElement; private revG: Ctx;
  private tmpC: HTMLCanvasElement; private tmpG: Ctx;
  private drops: Drop[] = []; private splashes: Splash[] = [];
  private frameNo = 0;
  private lastSim: Sim | null = null;
  jogGlow = 0; jogDir = 1;

  constructor(cv: HTMLCanvasElement) {
    this.cv = cv;
    this.g = cv.getContext('2d', { alpha: false })!;
    [this.grimeC, this.grimeG] = canvas(FW, FH);
    this.grimeI = this.grimeG.createImageData(FW, FH); this.grime32 = new Uint32Array(this.grimeI.data.buffer);
    [this.upC, this.upG] = canvas(FW, FH);
    this.upI = this.upG.createImageData(FW, FH); this.up32 = new Uint32Array(this.upI.data.buffer);
    [this.discGC, this.discGG] = canvas(DN, DN);
    this.discI = this.discGG.createImageData(DN, DN); this.disc32 = new Uint32Array(this.discI.data.buffer);
    [this.waterC, this.waterG] = canvas(GW, GH);
    this.waterI = this.waterG.createImageData(GW, GH); this.water32 = new Uint32Array(this.waterI.data.buffer);
    [this.maskC, this.maskG] = canvas(GW, GH);
    this.maskI = this.maskG.createImageData(GW, GH); this.mask32 = new Uint32Array(this.maskI.data.buffer);
    [this.outC, this.outG] = canvas(W, H);
    [this.revC, this.revG] = canvas(W / 2, H / 2);
    [this.tmpC, this.tmpG] = canvas(W, H);
  }

  setArt(art: Art) {
    this.art = art;
    const unit = new DOMMatrix().scale(1 / art.scale);
    this.apronP = this.g.createPattern(art.apron, 'repeat');
    this.apronP?.setTransform(unit);
    this.tapeP = this.g.createPattern(art.tape, 'repeat-y');
    if (!this.wetC) {
      [this.wetC, this.wetG] = canvas(art.wet.width, art.wet.height);
      [this.discC, this.discCG] = canvas(art.disc.width, art.disc.height);
    }
    if (this.look) this.setLook(this.look);
    this.lastSim = null;
  }

  /** Repaint the operator's sprayer for the equipped look. */
  setLook(look: Look) {
    this.look = look;
    this.hoseP = hosePaint(look.hose);
    if (this.art) this.noz = [paintNozzle(this.art.scale, false, { look }), paintNozzle(this.art.scale, true, { look })];
  }

  resize() {
    const vw = (this.vw = window.innerWidth), vh = (this.vh = window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2) * this.quality;
    this.cv.width = Math.round(vw * this.dpr);
    this.cv.height = Math.round(vh * this.dpr);
    const top = this.inset.top, room = Math.max(1, vh - top - this.inset.bottom);
    this.fit = Math.min(vw / W, room / H);
    this.ox = (vw - W * this.fit) / 2;
    // spare height goes mostly below the machine, where the thumbs are
    this.oy = top + (room - H * this.fit) * 0.3;
    this.look3();
  }

  /** Point the camera: zoom z, centred on world (x, y), held inside the scene. */
  setCamera(z: number, x: number, y: number) {
    this.zoom = z = clamp(z, 1, ZOOM_MAX);
    const hw = W / (2 * z), hh = H / (2 * z);
    this.cx = clamp(x, hw, W - hw);
    this.cy = clamp(y, hh, H - hh);
    this.look3();
  }
  private look3() {
    this.scale = this.fit * this.zoom;
    this.tx = this.ox + (W / 2) * this.fit - this.cx * this.scale;
    this.ty = this.oy + (H / 2) * this.fit - this.cy * this.scale;
  }
  /** The camera centre that puts world point (px, py) at screen (sx, sy) at zoom z. */
  centreFor(z: number, px: number, py: number, sx: number, sy: number) {
    const s = this.fit * z;
    return { x: px - (sx - this.ox - (W / 2) * this.fit) / s, y: py - (sy - this.oy - (H / 2) * this.fit) / s };
  }

  toWorld(sx: number, sy: number) {
    return { x: (sx - this.tx) / this.scale, y: (sy - this.ty) / this.scale };
  }
  toScreen(wx: number, wy: number) {
    return { x: this.tx + wx * this.scale, y: this.ty + wy * this.scale };
  }
  /** The world rectangle the screen shows. */
  view() {
    return { x0: -this.tx / this.scale, y0: -this.ty / this.scale, x1: (this.vw - this.tx) / this.scale, y1: (this.vh - this.ty) / this.scale };
  }

  // ---------------------------------------------------------------- grime images
  private buildGrime(sim: Sim) {
    const { paste, film, grain } = sim, out = this.grime32, zone = sim.L.zone;
    for (let y = 1; y < FH - 1; y++) {
      let i = y * FW + 1;
      for (let x = 1; x < FW - 1; x++, i++) {
        const p = paste[i], f = film[i];
        if (p <= 0.004 && f <= 0.004) { out[i] = 0; continue; }
        out[i] = shade(p, f, grain[i], paste[i + 1] - paste[i - 1] + paste[i + FW] - paste[i - FW], zone[i] === 0 ? 0.6 : 1);
      }
    }
    this.grimeG.putImageData(this.grimeI, 0, 0);
  }

  private buildUpper(sim: Sim) {
    const { uPaste, uFilm, grain } = sim, out = this.up32, up = sim.L.up;
    for (let y = 1; y < FH - 1; y++) {
      let i = y * FW + 1;
      for (let x = 1; x < FW - 1; x++, i++) {
        if (up[i] === Up.None || up[i] === Up.Belt || up[i] === Up.Frame) { out[i] = 0; continue; }
        const p = uPaste[i], f = uFilm[i];
        if (p <= 0.004 && f <= 0.004) { out[i] = 0; continue; }
        out[i] = shade(p, f, grain[i], uPaste[i + 1] - uPaste[i - 1] + uPaste[i + FW] - uPaste[i - FW], 1);
      }
    }
    this.upG.putImageData(this.upI, 0, 0);
  }

  private buildDisc(sim: Sim) {
    const { dPaste, dFilm, dRust, grain } = sim, out = this.disc32, dz = sim.L.dz;
    for (let j = 1; j < DN - 1; j++)
      for (let i = 1; i < DN - 1; i++) {
        const k = j * DN + i;
        if (dz[k] === DZ.Out) { out[k] = 0; continue; }
        const p = dPaste[k], f = dFilm[k], r = dRust[k], n = grain[k];
        let px = shade(p, f, n, dPaste[k + 1] - dPaste[k - 1] + dPaste[k + DN] - dPaste[k - DN], 1);
        if (r > 0.01 && (px >>> 24) < 200) {
          // rust bloom: mottled orange-brown under whatever sludge sits on it
          const a0 = (px >>> 24) / 255, ra = Math.min(0.9, r * 1.5) * (0.62 + 0.38 * n) * (1 - a0);
          const m = hash(i >> 1, j >> 1, 5);
          const rr = 150 + 46 * m, rg = 74 + 34 * m, rb = 24 + 14 * m;
          const a = a0 + ra;
          const R = ((px & 255) * a0 + rr * ra) / a, G = (((px >> 8) & 255) * a0 + rg * ra) / a, B = (((px >> 16) & 255) * a0 + rb * ra) / a;
          px = ((a * 255) << 24) | (B << 16) | (G << 8) | R;
        }
        out[k] = px;
      }
    this.discGG.putImageData(this.discI, 0, 0);
    // composite: rotating disc, fixed light, grime riding on it
    const g = this.discCG, s = this.art.scale, size = this.discC.width / s;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, this.discC.width, this.discC.height);
    g.setTransform(s, 0, 0, s, (size / 2) * s, (size / 2) * s);
    g.save();
    g.rotate(sim.discAngle);
    g.drawImage(this.art.disc, -size / 2, -size / 2, size, size);
    g.restore();
    g.globalCompositeOperation = 'source-atop';
    const cg = g.createConicGradient(-0.5, 0, 0);
    const stops: [number, string][] = [[0, 'rgba(255,255,255,0.46)'], [0.07, 'rgba(255,255,255,0.05)'], [0.2, 'rgba(0,10,20,0.22)'], [0.36, 'rgba(0,10,20,0.05)'], [0.5, 'rgba(255,255,255,0.40)'], [0.58, 'rgba(255,255,255,0.04)'], [0.72, 'rgba(0,10,20,0.24)'], [0.88, 'rgba(0,10,20,0.04)'], [1, 'rgba(255,255,255,0.46)']];
    for (const [o, c] of stops) cg.addColorStop(o, c);
    g.fillStyle = cg;
    g.beginPath(); g.arc(0, 0, DISC.rimIn - 1, 0, TAU); g.arc(0, 0, DISC.hubR + 1, TAU, 0, true);
    // the sheen is on the steel face, not down the holes
    for (let q = 0; q < 4; q++) {
      const a = Math.PI / 4 + (q * TAU) / 4 + sim.discAngle, hx = Math.cos(a) * DISC.holeDist, hy = Math.sin(a) * DISC.holeDist;
      g.moveTo(hx + DISC.holeR + 0.5, hy); g.arc(hx, hy, DISC.holeR + 0.5, TAU, 0, true); // TAU to 0: a whole turn the other way
    }
    g.fill();
    g.globalCompositeOperation = 'source-over';
    g.save();
    g.rotate(sim.discAngle);
    g.drawImage(this.discGC, -DN, -DN, DN * 2, DN * 2);
    g.restore();
  }

  private buildWater(sim: Sim, time: number) {
    const { w, sed, vx, vy, wet } = sim, out = this.water32, mask = this.mask32;
    const tick = (time * 14) | 0;
    for (let y = 1; y < GH - 1; y++) {
      let i = y * GW + 1;
      for (let x = 1; x < GW - 1; x++, i++) {
        const wv = wet[i];
        mask[i] = wv > 0.01 ? (((wv > 1 ? 1 : wv) * 255) << 24) | 0xffffff : 0;
        const wi = w[i];
        if (wi <= RET * 0.8) { out[i] = 0; continue; }
        const d = wi - RET * 0.8;
        const m = clamp((sed[i] / (wi + 0.01)) * 2.2);
        let a = Math.min(0.46, 0.08 + d * 0.9);
        a = a * (0.5 + 0.5 * m) + m * Math.min(0.5, d * 4);
        let r = 168 - 126 * m, g2 = 198 - 150 * m, b = 206 - 170 * m;
        // surface slope catches the light
        const sl = w[i - 1] - w[i + 1] + (w[i - GW] - w[i + GW]);
        let sp = sl > 0 ? Math.min(1, sl * 9) : Math.max(-0.5, sl * 5);
        const v2 = vx[i] * vx[i] + vy[i] * vy[i];
        if (v2 > 0.02 && hash(x + ((vx[i] > 0 ? -tick : tick) >> 1), y - tick, 3) > 0.9) sp += 0.6 * Math.min(1, v2 * 3);
        if (sp > 0) { r += (255 - r) * sp; g2 += (255 - g2) * sp; b += (255 - b) * sp; a += sp * 0.42; }
        else { r *= 1 + sp * 0.6; g2 *= 1 + sp * 0.6; b *= 1 + sp * 0.6; a -= sp * 0.2; }
        if (a > 0.9) a = 0.9;
        out[i] = ((a * 255) << 24) | (b << 16) | (g2 << 8) | r;
      }
    }
    this.waterG.putImageData(this.waterI, 0, 0);
    this.maskG.putImageData(this.maskI, 0, 0);
  }

  private buildWet() {
    const g = this.wetG;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, this.wetC.width, this.wetC.height);
    g.drawImage(this.art.wet, 0, 0);
    g.globalCompositeOperation = 'destination-in';
    g.imageSmoothingEnabled = true;
    g.drawImage(this.maskC, 0, 0, this.wetC.width, this.wetC.height);
  }

  // -------------------------------------------------------------------- inspection
  prepareInspection(sim: Sim) {
    this.rakeT = Infinity;
    const found = this.traceOutlines(sim);
    this.revG.clearRect(0, 0, W / 2, H / 2);
    return found;
  }

  /** Raking light (inspection upgrade): sweep a low light across the pan and show what is left. */
  startRake(sim: Sim) {
    this.traceOutlines(sim);
    this.rakeT = 0;
  }

  private drawRake(g: Ctx, dt: number) {
    const T = 1.6;
    this.rakeT += dt;
    if (this.rakeT > T + 0.6) { this.rakeT = Infinity; return; }
    const u = Math.min(1, this.rakeT / T), y = HOUSE.y0 - 120 + (HOUSE.y1 - HOUSE.y0 + 240) * u;
    const fade = this.rakeT > T ? 1 - (this.rakeT - T) / 0.6 : 1;
    const t = this.tmpG;
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.globalCompositeOperation = 'source-over';
    t.clearRect(0, 0, W, H);
    // residue catches the low light as an amber glint, ringed in the inspector's red
    if (this.resC) {
      t.imageSmoothingEnabled = true;
      t.drawImage(this.resC, 0, 0, W, H);
      t.globalCompositeOperation = 'source-in';
      t.fillStyle = 'rgba(255,196,48,0.42)';
      t.fillRect(0, 0, W, H);
      t.globalCompositeOperation = 'source-over';
    }
    t.drawImage(this.outC, 0, 0);
    t.globalCompositeOperation = 'destination-in';
    const band = t.createLinearGradient(0, y - 260, 0, y + 40);
    band.addColorStop(0, 'rgba(0,0,0,0)'); band.addColorStop(0.75, 'rgba(0,0,0,0.85)'); band.addColorStop(0.9, 'rgba(0,0,0,1)'); band.addColorStop(1, 'rgba(0,0,0,0)');
    t.fillStyle = band;
    t.fillRect(0, 0, W, H);
    t.globalCompositeOperation = 'source-over';
    const glow = g.createLinearGradient(0, y - 70, 0, y + 30);
    glow.addColorStop(0, 'rgba(255,240,200,0)'); glow.addColorStop(0.8, `rgba(255,240,200,${0.22 * fade})`); glow.addColorStop(1, 'rgba(255,240,200,0)');
    g.fillStyle = glow;
    g.fillRect(HOUSE.x0, y - 70, HOUSE.x1 - HOUSE.x0, 100);
    g.globalAlpha = 0.9 * fade;
    g.drawImage(this.tmpC, 0, 0);
    g.globalAlpha = 1;
  }

  private traceOutlines(sim: Sim) {
    const d = sim.dirtField(), g = this.tmpG;
    const [mc, mg] = canvas(FW, FH), im = mg.createImageData(FW, FH), px = new Uint32Array(im.data.buffer);
    let found = 0;
    for (let y = 1; y < FH - 1; y++)
      for (let x = 1; x < FW - 1; x++) {
        const i = y * FW + x;
        const v = (d[i] * 2 + d[i - 1] + d[i + 1] + d[i - FW] + d[i + FW]) / 6;
        if (v > 0.42) { px[i] = 0xff0000ff; found++; }
      }
    mg.putImageData(im, 0, 0);
    this.resC = mc;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, W, H);
    g.imageSmoothingEnabled = true;
    for (let k = 0; k < 8; k++) g.drawImage(mc, Math.cos((k * TAU) / 8) * 2.6, Math.sin((k * TAU) / 8) * 2.6, W, H);
    g.globalCompositeOperation = 'destination-out';
    for (let k = 0; k < 3; k++) g.drawImage(mc, 0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 0.09;
    g.drawImage(mc, 0, 0, W, H);
    g.globalAlpha = 1;
    this.outG.clearRect(0, 0, W, H);
    this.outG.drawImage(this.tmpC, 0, 0);
    return found;
  }

  // -------------------------------------------------------------------------- draw
  draw(f: Frame) {
    const g = this.g, art = this.art, sim = f.sim, k = this.dpr * this.scale, v = this.view();
    this.frameNo++;
    g.setTransform(k, 0, 0, k, this.tx * this.dpr, this.ty * this.dpr);
    g.imageSmoothingEnabled = true;
    // the shop floor runs on past the scene: bare concrete, and the floor tape down both sides
    if (v.x0 < 0 || v.y0 < 0 || v.x1 > W || v.y1 > H) {
      g.fillStyle = this.apronP ?? '#9a9b97';
      g.fillRect(v.x0 - 1, v.y0 - 1, v.x1 - v.x0 + 2, v.y1 - v.y0 + 2);
      if (this.tapeP)
        for (const x of [12, 786]) {
          // tape stripes repeat every 34; the scene's tape starts at y = -20
          this.tapeP.setTransform(new DOMMatrix().translate(x, -20 - TAPE.h * 4).scale(1 / art.scale));
          g.fillStyle = this.tapeP;
          if (v.y0 < 0) g.fillRect(x, v.y0 - 1, TAPE.w, -v.y0 + 1.5);
          if (v.y1 > H) g.fillRect(x, H - 0.5, TAPE.w, v.y1 - H + 1.5);
        }
    }
    g.drawImage(art.base, 0, 0, W, H);

    if (sim) {
      if (sim !== this.lastSim) { sim.grimeDirty = sim.upperDirty = sim.discDirty = true; this.lastSim = sim; this.drops.length = this.splashes.length = 0; }
      if (sim.grimeDirty) { this.buildGrime(sim); sim.grimeDirty = false; }
      if (sim.upperDirty) { this.buildUpper(sim); sim.upperDirty = false; }
      if (sim.discDirty) { this.buildDisc(sim); sim.discDirty = false; }
      this.buildWater(sim, f.time);
      if (this.frameNo % 3 === 0) this.buildWet();
      g.drawImage(this.grimeC, 0, 0, W, H);
      const ds = this.discC.width / art.scale;
      g.drawImage(this.discC, DISC.x - ds / 2, DISC.y - ds / 2, ds, ds);
      this.drawDebris(g, sim, false);
      g.drawImage(this.waterC, 0, 0, W, H);
      g.drawImage(art.upper, UPPER.x, UPPER.y, UPPER.w, UPPER.h);
      g.drawImage(this.upC, 0, 0, W, H);
      paintBelt(g, sim.discAngle);
      g.drawImage(this.wetC, 0, 0, W, H);
      this.drawDebris(g, sim, true);
      this.drawHose(g, sim, f.time);
      if (this.jogGlow > 0) this.drawJog(g, f.dt);
    } else {
      const ds = art.disc.width / art.scale;
      g.drawImage(art.disc, DISC.x - ds / 2, DISC.y - ds / 2, ds, ds);
      g.drawImage(art.upper, UPPER.x, UPPER.y, UPPER.w, UPPER.h);
      paintBelt(g, 0);
      paintHoseGloss(g, art.hose);
    }

    this.drawLid(g, f.lid);
    if (sim) this.drawSpray(g, sim, f);
    if (sim && this.rakeT !== Infinity && !f.inspect) this.drawRake(g, f.dt);
    if (f.nozzle.visible > 0.01) {
      if (sim && !f.inspect) this.drawDisco(g, f.nozzle, f.time);
      this.drawNozzle(g, f.nozzle, f.dt);
    }
    if (f.nozzle.reticle > 0.01 && !f.inspect) this.drawReticle(g, f.nozzle);
    if (f.inspect) this.drawInspect(g, f.inspect);
    if (f.blackout > 0) {
      g.fillStyle = `rgba(3,4,6,${f.blackout})`;
      g.fillRect(v.x0 - 2, v.y0 - 2, v.x1 - v.x0 + 4, v.y1 - v.y0 + 4);
    }
  }

  private drawLid(g: Ctx, t: number) {
    const art = this.art, hy = HOUSE.y0;
    const e = t * t * (3 - 2 * t), th = (e * 97 * Math.PI) / 180, c = Math.cos(th);
    if (c > 0.004) {
      g.save();
      g.translate(0, hy);
      g.scale(1, c);
      g.translate(0, -hy);
      g.drawImage(art.lid, LID.x, LID.y, LID.w, LID.h);
      if (e > 0) { g.fillStyle = `rgba(0,20,0,${0.3 * (1 - c)})`; g.beginPath(); g.roundRect(HOUSE.x0 - 5, HOUSE.y0 - 2, 690, 721, 30); g.fill(); }
      g.restore();
    } else if (c < -0.004) {
      const kk = Math.min(1, -c / 0.1219), iw = art.lidInner.width / art.scale, ih = art.lidInner.height / art.scale;
      g.save();
      g.translate(0, hy);
      g.scale(1, kk);
      g.drawImage(art.lidInner, HOUSE.x0 - 15, -98, iw, ih);
      g.restore();
    }
  }

  private drawJog(g: Ctx, dt: number) {
    this.jogGlow = Math.max(0, this.jogGlow - dt * 1.4);
    const a = this.jogGlow, d = this.jogDir, sweep = (1 - a) * 1.5;
    g.save();
    g.translate(DISC.x, DISC.y);
    g.strokeStyle = `rgba(255,255,255,${0.85 * a})`;
    g.fillStyle = g.strokeStyle;
    g.lineWidth = 4;
    g.lineCap = 'round';
    for (let q = 0; q < 2; q++) {
      const a0 = q * Math.PI + 2.2 + d * sweep, a1 = a0 + d * 0.9;
      g.beginPath(); g.arc(0, 0, DISC.r * 0.8, a0, a1, d < 0); g.stroke();
      g.save();
      g.translate(Math.cos(a1) * DISC.r * 0.8, Math.sin(a1) * DISC.r * 0.8);
      g.rotate(a1 + (d > 0 ? Math.PI / 2 : -Math.PI / 2));
      g.beginPath(); g.moveTo(13, 0); g.lineTo(-5, -9); g.lineTo(-5, 9); g.closePath(); g.fill();
      g.restore();
    }
    g.restore();
  }

  private drawDebris(g: Ctx, sim: Sim, upper: boolean) {
    g.lineCap = 'round';
    for (const d of sim.debris) {
      if (!d.alive || d.upper !== upper) continue;
      g.save();
      g.translate(d.x, d.y);
      g.rotate(d.rot);
      const s = d.size;
      if (d.kind === GRIT) {
        // crumb of spent abrasive and dried swarf: dull, irregular, a glint of steel in it
        const r = (1.9 + d.seed * 1.5) * s;
        g.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * TAU, rr = r * (0.7 + 0.5 * hash(k, (d.seed * 977) | 0, 13));
          k ? g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        g.closePath();
        g.fillStyle = 'rgba(10,12,8,0.35)';
        g.save(); g.translate(0.8, 1.1); g.fill(); g.restore();
        g.fillStyle = d.seed > 0.6 ? '#5b574d' : d.seed > 0.3 ? '#4a463e' : '#6a655a';
        g.fill();
        g.strokeStyle = 'rgba(210,205,190,0.45)';
        g.lineWidth = 0.6;
        g.beginPath(); g.arc(-0.3, -0.3, r * 0.75, 3.4, 4.9); g.stroke();
        if (d.seed > 0.45) { g.fillStyle = 'rgba(240,244,248,0.85)'; g.fillRect(r * 0.2, -r * 0.4, 0.9, 0.9); }
      } else {
        // steel burr curl: a sliver of edge wound into a tight coil
        const L = 11 * s, rr = 3.2 * s, turns = 2.5 + d.seed * 1.5;
        const coil = (ox: number, oy: number) => {
          g.beginPath();
          for (let k = 0; k <= 48; k++) {
            const u = k / 48, ph = u * turns * TAU + d.seed * 6;
            const x = (u - 0.5) * 2 * L + Math.cos(ph) * rr + ox, y = Math.sin(ph) * rr * 0.8 + (d.seed - 0.5) * 6 * Math.sin(u * Math.PI) + oy;
            k ? g.lineTo(x, y) : g.moveTo(x, y);
          }
        };
        g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 2.6; coil(1.2, 1.8); g.stroke();
        g.strokeStyle = '#7d848b'; g.lineWidth = 2; coil(0, 0); g.stroke();
        g.strokeStyle = 'rgba(236,242,248,0.9)'; g.lineWidth = 0.7; coil(-0.4, -0.5); g.stroke();
      }
      g.restore();
    }
  }

  private drawHose(g: Ctx, sim: Sim, time: number) {
    const pts = this.art.hose, n = pts.length;
    const flow = sim.drainFlow, murk = sim.drainMurk;
    g.save();
    g.lineCap = 'butt';
    if (flow > 0.01 || sim.clogged) {
      const col = `rgba(${lerp(190, 34, murk) | 0},${lerp(215, 42, murk) | 0},${lerp(215, 30, murk) | 0},${sim.clogged ? 0.75 : 0.25 + 0.5 * Math.min(1, flow * 2 + murk)})`;
      g.strokeStyle = col;
      g.lineWidth = 12;
      g.beginPath();
      const end = sim.clogged ? Math.round(n * 0.2) : n - 1;
      for (let i = 0; i <= end; i++) i ? g.lineTo(pts[i].x, pts[i].y) : g.moveTo(pts[i].x, pts[i].y);
      g.stroke();
      if (!sim.clogged) {
        // slugs of air and froth moving with the water
        g.strokeStyle = 'rgba(255,255,255,0.22)';
        g.lineWidth = 6;
        g.lineCap = 'round';
        g.setLineDash([2, 37, 6, 53]);
        g.lineDashOffset = -time * (60 + flow * 220);
        g.stroke();
        g.setLineDash([]);
      }
    }
    if (sim.clogged) {
      const p = pts[Math.round(n * 0.2)];
      g.fillStyle = '#131610';
      g.beginPath(); g.ellipse(p.x, p.y, 7.5, 12, Math.atan2(p.nx, -p.ny) + Math.PI / 2, 0, TAU); g.fill();
    }
    for (const pk of sim.packets) {
      const p = pts[Math.min(n - 1, Math.max(0, Math.round(pk.s * (n - 1))))];
      g.fillStyle = pk.kind === GRIT ? '#4a463e' : '#9aa1a8';
      g.beginPath(); g.ellipse(p.x, p.y, pk.kind === GRIT ? 3.5 : 4, pk.kind === GRIT ? 3 : 8, Math.atan2(p.nx, -p.ny) + Math.PI / 2, 0, TAU); g.fill();
    }
    g.restore();
    paintHoseGloss(g, pts);
    // water falling from the hose end into the floor drain
    if (flow > 0.03 && !sim.clogged) {
      const e = pts[n - 1];
      g.fillStyle = `rgba(${lerp(215, 60, murk) | 0},${lerp(235, 70, murk) | 0},${lerp(240, 55, murk) | 0},0.6)`;
      g.beginPath(); g.ellipse(e.x - 12, e.y + 3, 12 + flow * 8, 6 + flow * 3, 0.2, 0, TAU); g.fill();
    }
  }

  private drawSpray(g: Ctx, sim: Sim, f: Frame) {
    const nz = f.nozzle, hit = sim.hit, dt = f.dt;
    const { drops, splashes } = this;
    if (nz.firing && hit.on) {
      const pat = nz.pattern;
      const count = Math.round((pat === JET ? 7 : pat === FLAT ? 13 : pat === SHOWER ? 18 : 9) * Math.min(3, dt * 60) * (0.35 + 0.65 * nz.pressure));
      const ux = hit.ux, uy = hit.uy;
      // the hand stays below the machine, so the stream is long: keep it light enough to see through
      const thin = clamp(240 / Math.hypot(nz.tx - nz.tipX, nz.ty - nz.tipY), 0.3, 1);
      for (let i = 0; i < count; i++) {
        // sample the footprint; SHOWER favours a ring of separate streams
        let a = Math.random() * TAU, r = Math.sqrt(Math.random());
        if (pat === SHOWER) { a = (((Math.random() * 9) | 0) / 9) * TAU + (Math.random() - 0.5) * 0.12; r = Math.random() < 0.7 ? 0.72 + Math.random() * 0.12 : Math.random() * 0.4; }
        const al = Math.cos(a) * r * hit.a, cr = Math.sin(a) * r * hit.b;
        const x1 = nz.tx + ux * al - uy * cr, y1 = nz.ty + uy * al + ux * cr;
        drops.push({ x0: nz.tipX, y0: nz.tipY, x1, y1, t: 0, life: pat === MIST ? 0.3 : 0.1 + Math.random() * 0.05, w: pat === JET ? 2.4 : pat === MIST ? 1 : 1.5, a: (pat === MIST ? 0.22 : 0.75) * (0.25 + 0.75 * thin) });
        if (Math.random() < (pat === MIST ? 0.1 : 0.5)) {
          const sp = (pat === JET ? 170 : pat === FLAT ? 120 : 60) * (0.4 + hit.strength), sa = Math.random() * TAU;
          splashes.push({ x: x1, y: y1, vx: Math.cos(sa) * sp * Math.random() + ux * sp * 0.4, vy: Math.sin(sa) * sp * Math.random() + uy * sp * 0.4, t: 0, life: 0.18 + Math.random() * 0.2, r: 0.8 + Math.random() * 1.6, kind: 0 });
        }
      }
      // mist puff and sludge flecks at the impact
      if (Math.random() < 0.5) splashes.push({ x: nz.tx + (Math.random() - 0.5) * hit.b, y: nz.ty + (Math.random() - 0.5) * hit.a, vx: (Math.random() - 0.5) * 30, vy: -10 - Math.random() * 30, t: 0, life: 0.5, r: 10 + Math.random() * 16 + (pat === MIST ? 18 : 0), kind: 1 });
      if (hit.gunk > 0.05 && Math.random() < hit.gunk * 2) {
        const sa = Math.random() * TAU, sp = 60 + Math.random() * 160;
        splashes.push({ x: nz.tx, y: nz.ty, vx: Math.cos(sa) * sp + ux * 60, vy: Math.sin(sa) * sp + uy * 60, t: 0, life: 0.25 + Math.random() * 0.2, r: 1.2 + Math.random() * 2.2, kind: 2 });
      }
      if (hit.motor > 0.02 && Math.random() < 0.5) {
        const x = clamp(nz.tx + (Math.random() - 0.5) * 60, MOTOR.x0, MOTOR.x1), y = clamp(nz.ty + (Math.random() - 0.5) * 60, MOTOR.y0, MOTOR.y1);
        splashes.push({ x, y, vx: (Math.random() - 0.5) * 80, vy: -40 - Math.random() * 60, t: 0, life: 0.12 + Math.random() * 0.12, r: 1 + Math.random(), kind: 3 });
      }
      // faint body of the spray
      const px = -uy, py = ux, ex = nz.tx, ey = nz.ty;
      const gr = g.createLinearGradient(nz.tipX, nz.tipY, ex, ey);
      const a0 = (pat === JET ? 0.3 : pat === MIST ? 0.12 : 0.24) * thin;
      gr.addColorStop(0, `rgba(255,255,255,${a0})`);
      gr.addColorStop(1, `rgba(255,255,255,${a0 * 0.25})`);
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(nz.tipX + px * 4, nz.tipY + py * 4);
      g.lineTo(ex + px * hit.b, ey + py * hit.b);
      g.lineTo(ex - px * hit.b, ey - py * hit.b);
      g.lineTo(nz.tipX - px * 4, nz.tipY - py * 4);
      g.closePath(); g.fill();
      if (pat === JET) {
        // the solid core of the jet, breaking up as it runs out of reach
        const solid = clamp(1.25 - hit.d3 / 520);
        g.lineCap = 'round';
        g.strokeStyle = `rgba(255,255,255,${(0.22 + 0.2 * solid) * thin})`;
        g.lineWidth = 7;
        g.beginPath(); g.moveTo(nz.tipX, nz.tipY); g.lineTo(ex, ey); g.stroke();
        g.strokeStyle = `rgba(255,255,255,${(0.35 + 0.55 * solid) * (0.4 + 0.6 * thin)})`;
        g.lineWidth = 2.6;
        g.setLineDash(solid > 0.7 ? [] : [14 * solid + 4, 9 - 6 * solid]);
        g.lineDashOffset = -f.time * 900;
        g.beginPath(); g.moveTo(nz.tipX, nz.tipY); g.lineTo(ex, ey); g.stroke();
        g.setLineDash([]);
      }
      // white water where it lands
      const ir = Math.min(hit.b, 46) * (pat === JET ? 2.2 : 0.9), ia = pat === MIST ? 0.1 : pat === JET ? 0.5 : 0.22;
      const ig = g.createRadialGradient(ex, ey, 0, ex, ey, ir);
      ig.addColorStop(0, `rgba(255,255,255,${ia})`);
      ig.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = ig;
      g.fillRect(ex - ir, ey - ir, ir * 2, ir * 2);
    }
    g.lineCap = 'round';
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.t += dt;
      if (d.t >= d.life) { drops[i] = drops[drops.length - 1]; drops.pop(); continue; }
      const t1 = d.t / d.life, t0 = Math.max(0, t1 - Math.min(0.3, 70 / (Math.hypot(d.x1 - d.x0, d.y1 - d.y0) + 1)));
      g.strokeStyle = `rgba(245,252,255,${d.a * (0.35 + 0.65 * t1)})`;
      g.lineWidth = d.w * (0.7 + t1 * 0.6);
      g.beginPath();
      g.moveTo(lerp(d.x0, d.x1, t0), lerp(d.y0, d.y1, t0));
      g.lineTo(lerp(d.x0, d.x1, t1), lerp(d.y0, d.y1, t1));
      g.stroke();
    }
    for (let i = splashes.length - 1; i >= 0; i--) {
      const s = splashes[i];
      s.t += dt;
      if (s.t >= s.life) { splashes[i] = splashes[splashes.length - 1]; splashes.pop(); continue; }
      const t = s.t / s.life;
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.kind === 1) {
        const r = s.r * (0.6 + t), gr = g.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
        gr.addColorStop(0, `rgba(255,255,255,${0.2 * (1 - t)})`);
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.fillRect(s.x - r, s.y - r, r * 2, r * 2);
        continue;
      }
      g.fillStyle = s.kind === 0 ? `rgba(255,255,255,${0.85 * (1 - t)})` : s.kind === 2 ? `rgba(22,28,20,${1 - t * t})` : `rgba(255,${200 + ((Math.random() * 55) | 0)},120,${1 - t})`;
      g.beginPath(); g.arc(s.x, s.y, s.r * (1 - t * 0.4), 0, TAU); g.fill();
    }
  }

  /** A disco sprayer throws light round the machine. */
  private drawDisco(g: Ctx, n: NozzleState, t: number) {
    const look = this.look;
    if (!look) return;
    const ball = look.body.style === 'disco', mini = look.charm.style === 'disco';
    if (!ball && !mini) return;
    const cols = ['255,255,255', '255,255,255', '255,122,217', '122,240,255', '255,242,122'];
    const cx = n.gx - 40, cy = n.gy - 300, count = ball ? 26 : 10;
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < count; i++) {
      const a = i * 2.39996 + t * (ball ? 0.32 : 0.5), r = 70 + ((i * 97) % 330);
      const x = cx + Math.cos(a) * r * 1.15, y = cy + Math.sin(a) * r * 0.85;
      if (x < 0 || x > W || y < 0 || y > H) continue;
      const tw = 0.55 + 0.45 * Math.sin(t * 3 + i * 1.7);
      g.fillStyle = `rgba(${cols[i % cols.length]},${(ball ? 0.2 : 0.14) * tw * n.visible})`;
      g.beginPath(); g.ellipse(x, y, 4 + (i % 3) * 1.6, 3 + (i % 2) * 1.4, a, 0, TAU); g.fill();
    }
    g.restore();
  }

  private drawNozzle(g: Ctx, n: NozzleState, dt: number) {
    g.save();
    g.globalAlpha = Math.min(1, n.visible);
    {
      // supply hose: runs from the sprite's hose stub back off the bottom of the screen
      const a = n.angle + Math.PI / 2, c = Math.cos(a), s = Math.sin(a), k = n.scale;
      const at = (lx: number, ly: number): [number, number] => [n.gx + (lx * c - ly * s) * k, n.gy + (lx * s + ly * c) * k];
      const [x0, y0] = at(52, 290), [x1, y1] = at(120, 420);
      const ex = Math.max(W + 70, x1 + 60), ey = Math.max(H + 110, this.view().y1 + 90);
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(x0, y0); g.bezierCurveTo(x1, y1, ex - 40, y1 + (ey - y1) * 0.45, ex, ey);
      const hp = this.hoseP ?? { edge: '#143d1f', body: '#1f6b34', hi: 'rgba(140,220,150,0.3)', rib: '', style: 'garden' };
      g.strokeStyle = hp.edge; g.lineWidth = 50 * k; g.stroke();
      g.strokeStyle = hp.body; g.lineWidth = 44 * k; g.stroke();
      if (hp.style === 'braid' || hp.style === 'steel') { g.strokeStyle = hp.rib; g.lineWidth = 40 * k; g.setLineDash([1.2 * k, 6 * k]); g.stroke(); g.setLineDash([]); }
      g.strokeStyle = hp.hi; g.lineWidth = 8 * k; g.setLineDash([]); g.translate(-9 * k, -9 * k); g.stroke(); g.translate(9 * k, 9 * k);
    }
    g.translate(n.gx, n.gy);
    g.rotate(n.angle + Math.PI / 2);
    g.scale(n.scale, n.scale);
    // the operator's sleeve carries on below the sprite, so a tall screen never shows where the arm stops
    g.fillStyle = lin2(g);
    g.beginPath(); g.moveTo(-91, 306); g.lineTo(40, 306); g.lineTo(70, 1100); g.lineTo(-130, 1100); g.closePath(); g.fill();
    g.drawImage(this.noz[n.firing ? 1 : 0], -NOZ.px, -NOZ.py, NOZ.w, NOZ.h);
    if (this.look) {
      // the sprayer's acceleration shakes the googly eyes and swings the charm
      const v = this.fv;
      if (dt > 0) {
        if (Number.isNaN(v.px)) { v.px = n.gx; v.py = n.gy; }
        const vx = (n.gx - v.px) / dt, vy = (n.gy - v.py) / dt;
        const ax = clamp((vx - v.x) / dt, -4000, 4000), ay = clamp((vy - v.y) / dt, -4000, 4000);
        v.x += (vx - v.x) * Math.min(1, dt * 20); v.y += (vy - v.y) * Math.min(1, dt * 20);
        v.px = n.gx; v.py = n.gy;
        stepFlair(this.flair, dt, n.angle + Math.PI / 2, ax * 0.5, ay * 0.5, n.firing ? 26 + 14 * n.pressure : 2.5);
      }
      paintLive(g, this.look, this.flair);
    }
    g.restore();
  }

  /** Aim mark for two-thumb touch play: where the water will land. */
  private drawReticle(g: Ctx, n: NozzleState) {
    const a = n.reticle * (n.firing ? 0.4 : 0.95), r = n.firing ? 17 : 13;
    g.save();
    g.translate(n.tx, n.ty);
    g.lineCap = 'butt';
    for (const [col, w] of [[`rgba(0,0,0,${0.55 * a})`, 4], [`rgba(255,255,255,${a})`, 1.8]] as [string, number][]) {
      g.strokeStyle = col; g.lineWidth = w;
      g.beginPath();
      for (let q = 0; q < 4; q++) { const a0 = (q * Math.PI) / 2 + 0.3; g.moveTo(Math.cos(a0) * r, Math.sin(a0) * r); g.arc(0, 0, r, a0, a0 + Math.PI / 2 - 0.6); }
      g.stroke();
    }
    if (!n.firing) { g.fillStyle = `rgba(255,255,255,${a})`; g.beginPath(); g.arc(0, 0, 1.8, 0, Math.PI * 2); g.fill(); }
    g.restore();
  }

  private drawInspect(g: Ctx, ins: Inspect) {
    // accumulate where the beam has been
    const rg = this.revG;
    const gr = rg.createRadialGradient(ins.beamX / 2, ins.beamY / 2, 0, ins.beamX / 2, ins.beamY / 2, 70);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)');
    gr.addColorStop(0.7, 'rgba(255,255,255,0.5)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    rg.fillStyle = gr;
    rg.fillRect(ins.beamX / 2 - 70, ins.beamY / 2 - 70, 140, 140);
    const v = this.view();
    if (ins.dark > 0) {
      const d = g.createRadialGradient(ins.beamX, ins.beamY, 20, ins.beamX, ins.beamY, 230);
      d.addColorStop(0, 'rgba(6,8,12,0)');
      d.addColorStop(0.45, `rgba(6,8,12,${0.25 * ins.dark})`);
      d.addColorStop(1, `rgba(6,8,12,${0.8 * ins.dark})`);
      g.fillStyle = d;
      g.fillRect(v.x0 - 4, v.y0 - 4, v.x1 - v.x0 + 8, v.y1 - v.y0 + 8);
      const wm = g.createRadialGradient(ins.beamX, ins.beamY, 0, ins.beamX, ins.beamY, 150);
      wm.addColorStop(0, `rgba(255,244,214,${0.16 * ins.dark})`);
      wm.addColorStop(1, 'rgba(255,244,214,0)');
      g.fillStyle = wm;
      g.fillRect(ins.beamX - 150, ins.beamY - 150, 300, 300);
    }
    const t = this.tmpG;
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.globalCompositeOperation = 'source-over';
    t.clearRect(0, 0, W, H);
    t.drawImage(this.outC, 0, 0);
    t.globalCompositeOperation = 'destination-in';
    t.drawImage(this.revC, 0, 0, W, H);
    t.globalCompositeOperation = 'source-over';
    g.globalAlpha = 0.82 + 0.18 * Math.sin(ins.t * 5);
    g.drawImage(this.tmpC, 0, 0);
    g.globalAlpha = 1;
  }
}

export const ZOOM_MAX = 3;

/** The charcoal shop-fleece sleeve, as painted on the sprite's cuff. */
function lin2(g: Ctx) {
  const gr = g.createLinearGradient(-86, 0, 40, 0);
  gr.addColorStop(0, '#101214'); gr.addColorStop(0.35, '#3a3f45'); gr.addColorStop(0.6, '#2a2e33'); gr.addColorStop(1, '#0b0c0e');
  return gr;
}

/** Colour of one grime cell: thin film under sludge, lit from the upper left. */
function shade(p: number, f: number, n: number, slope: number, k: number) {
  let af = f * 6.5;
  if (af > 0.74) af = 0.74;
  af *= 0.72 + 0.45 * n;
  let ap = (p - 0.02 - 0.04 * n) * 7;
  ap = ap < 0 ? 0 : ap > 1 ? 1 : ap;
  ap *= k;
  const a = ap + af * (1 - ap);
  if (a < 0.012) return 0;
  let s = slope * 150;
  s = s > 64 ? 64 : s < -24 ? -24 : s;
  const gl = n > 0.988 ? 46 : 0; // wet glints
  const wf = (af * (1 - ap)) / a, wp = ap / a;
  const tn = 9 * n;
  const r = (22 + s * 0.9 + gl + tn) * wp + (92 + 16 * n) * wf;
  const g = (30 + s + gl + tn) * wp + (94 + 16 * n) * wf;
  const b = (21 + s * 0.8 + gl * 0.9 + tn) * wp + (66 + 10 * n) * wf;
  return (((a > 1 ? 1 : a) * 255) << 24) | ((b < 0 ? 0 : b) << 16) | ((g < 0 ? 0 : g) << 8) | (r < 0 ? 0 : r);
}

void CELL; void FC; void OUTLET; void CURL; void FLAT;
