import './style.css';
import { Art, paintArt } from './art';
import { AudioEngine } from './audio';
import { H, NOZZLE_HOME, W, ZONE_NAMES } from './geom';
import { NOZ } from './nozzle';
import { Inspect, NozzleState, Renderer, ZOOM_MAX } from './render';
import { Challenge, Loadout, challenge, checkMilestones, loadout, lookOf, settle } from './progress';
import { currentShift, loadSave, storeSave } from './save';
import { boardAfterShift, closeSheets, fillCard, initScreens, openBench, openBoard, openCareer, openLog, wallet } from './screens';
import { syncBoard } from './board';
import { Report, SHIFTS, clockText } from './shifts';
import { FLAT, PATTERNS, Sim, SprayInput } from './sim';
import { clamp, lerp } from './util';

type Mode = 'title' | 'opening' | 'play' | 'inspect' | 'result' | 'closing' | 'trip';
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const cv = $<HTMLCanvasElement>('cv');
const R = new Renderer(cv);
const audio = new AudioEngine();
const save = loadSave();
audio.setMuted(save.muted);

let art: Art;
let sim: Sim | null = null;
let mode: Mode = 'title';
let shiftIdx = currentShift(save);
let pendingShift = -1;
let lid = 0;
let paused = false;
let pattern = FLAT;
let time = 0;
let blackout = 0, tripT = 0;
let inspect: Inspect | null = null;
let insDirt: Float32Array | null = null, insTick = 0;
let report: Report | null = null;
let showPct = false;
/** the optional challenge this shift runs under, and the equipment fitted for it */
let activeCh: Challenge | null = null;
let kit: Loadout = loadout(save);
let rakeCd = 0, dry = false;

// aim and nozzle
const aim = { x: 420, y: 620, px: 420, py: 620, speed: 0, down: false, pressure: 1, touch: false };
let reach = 0;
const noz: NozzleState = { gx: NOZZLE_HOME.x, gy: NOZZLE_HOME.y, angle: -1.9, scale: 1, tipX: 0, tipY: 0, tx: 420, ty: 620, firing: false, pattern, visible: 0, pressure: 1, reticle: 0 };
const spray: SprayInput = { on: false, tx: 0, ty: 0, nx: 0, ny: 0, hn: 300, pattern };

const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* unsupported */ } };

// ---------------------------------------------------------------- camera
/** Current and target zoom and centre; the renderer clamps them to the scene. */
const cam = { z: 1, x: W / 2, y: H / 2, zt: 1, xt: W / 2, yt: H / 2 };
const mouse = { x: 0, y: 0, inside: false };
const zoomEl = $('zoom'), zoomLvl = $('zoomLvl');
let lastZoomText = '';
/** Zoom to z (eased), keeping the world point under screen (sx, sy) where it is. */
function zoomTo(z: number, sx: number, sy: number, now = false) {
  z = clamp(z, 1, ZOOM_MAX);
  const p = R.toWorld(sx, sy), c = R.centreFor(z, p.x, p.y, sx, sy);
  cam.zt = z; cam.xt = c.x; cam.yt = c.y;
  if (now) { cam.z = z; cam.x = c.x; cam.y = c.y; R.setCamera(cam.z, cam.x, cam.y); cam.x = R.cx; cam.y = R.cy; }
}
/** Buttons and keys zoom in on wherever the water is going. */
function zoomStep(f: number) {
  const a = R.toScreen(aim.x, aim.y);
  zoomTo(cam.zt * f, clamp(a.x, 0, R.vw), clamp(a.y, 0, R.vh));
  audio.dial(); buzz(6);
}
function updateCamera(dt: number) {
  if (mode !== 'play') { cam.zt = 1; cam.xt = W / 2; cam.yt = H / 2; }
  else if (cam.zt > 1.01 && !paused) {
    const a = R.toScreen(aim.x, aim.y), vw = R.vw, vh = R.vh, top = R.inset.top + 40;
    if (aim.touch) {
      // keep the aim mark in the comfortable middle of the screen
      const x0 = vw * 0.2, x1 = vw * 0.8, y0 = top + (vh - top) * 0.12, y1 = vh * 0.66;
      cam.xt += (a.x < x0 ? a.x - x0 : a.x > x1 ? a.x - x1 : 0) / R.scale;
      cam.yt += (a.y < y0 ? a.y - y0 : a.y > y1 ? a.y - y1 : 0) / R.scale;
    } else if (mouse.inside) {
      // push the cursor against an edge of the screen to pan
      const band = 64, edge = (v: number, lo: number, hi: number) => (v < lo + band ? (v - lo - band) / band : v > hi - band ? (v - hi + band) / band : 0);
      cam.xt += (edge(mouse.x, 0, vw) * 650 * dt) / R.scale;
      cam.yt += (edge(mouse.y, top - 40, vh) * 650 * dt) / R.scale;
    }
  }
  const hw = W / (2 * cam.zt), hh = H / (2 * cam.zt);
  cam.xt = clamp(cam.xt, hw, W - hw); cam.yt = clamp(cam.yt, hh, H - hh);
  const e = Math.min(1, dt * 11);
  cam.z += (cam.zt - cam.z) * e; cam.x += (cam.xt - cam.x) * e; cam.y += (cam.yt - cam.y) * e;
  if (Math.abs(cam.z - cam.zt) < 0.002) cam.z = cam.zt;
  R.setCamera(cam.z, cam.x, cam.y);
  cam.x = R.cx; cam.y = R.cy;
  // a mouse aims at whatever is under it, wherever the camera has gone
  if (mode === 'play' && !aim.touch && mouse.inside) { const p = R.toWorld(mouse.x, mouse.y); aim.x = clamp(p.x, 0, W); aim.y = clamp(p.y, 0, H); }
  const t = cam.zt.toFixed(1) + '×';
  if (t !== lastZoomText) {
    lastZoomText = zoomLvl.textContent = t;
    $<HTMLButtonElement>('zoomOut').disabled = cam.zt <= 1.001;
    $<HTMLButtonElement>('zoomIn').disabled = cam.zt >= ZOOM_MAX - 0.001;
    zoomEl.classList.toggle('on', cam.zt > 1.001);
  }
}

// ------------------------------------------------------------ full screen
type FsDoc = Document & { webkitFullscreenElement?: Element; webkitFullscreenEnabled?: boolean; webkitExitFullscreen?: () => void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };
const fsDoc = document as FsDoc;
const canFull = !!(document.fullscreenEnabled || fsDoc.webkitFullscreenEnabled);
const standalone = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const iOS = /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1);
const isFull = () => !!(document.fullscreenElement || fsDoc.webkitFullscreenElement);
let fsAsked = false;
function goFull(on = !isFull()) {
  if (!canFull) { fsHint(); return; }
  try {
    if (on) {
      const el = document.documentElement as FsEl;
      const p = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : (el.webkitRequestFullscreen?.(), undefined);
      p?.then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('portrait').catch(() => { /* desktop */ })).catch(() => { /* refused */ });
    } else if (document.exitFullscreen) document.exitFullscreen().catch(() => { /* already out */ });
    else fsDoc.webkitExitFullscreen?.();
  } catch { /* not allowed here */ }
}
/** iPhone Safari has no full-screen mode for pages: point at Add to Home Screen instead. */
let hintTimer = 0;
function fsHint() {
  const el = $('fsHint');
  el.hidden = false;
  clearTimeout(hintTimer);
  hintTimer = window.setTimeout(() => (el.hidden = true), 6500);
}
function syncFull() {
  const full = isFull();
  $('fsBtn').classList.toggle('on', full);
  $('fsBtn').setAttribute('aria-label', full ? 'Exit full screen' : 'Full screen');
  $('fullBtn').textContent = !canFull ? 'FULL SCREEN HOW-TO' : full ? 'EXIT FULL SCREEN' : 'FULL SCREEN';
}

// ------------------------------------------------------------------------- UI
const hud = $('hud'), titleUi = $('titleUi'), menu = $('menu'), card = $('card');
const clockEl = $('clock'), galEl = $('gal'), moistEl = $('moist'), moistBar = moistEl.querySelector('b') as HTMLElement;
const statusEl = $('status'), pctEl = $('pct'), introEl = $('intro'), toastEl = $('toast');
let introTimer = 0, toastTimer = 0;
const last = { clock: '', gal: '', pct: '', moist: -1, status: '', zones: '' };
const zoneBar = $('zoneBar'), lampBtn = $<HTMLButtonElement>('lamp'), lampRing = $('lampRing'), chalEl = $('chal');
const ZONE_SHORT = ['', 'WHEEL', 'TABLE', 'RODS', 'PULL', 'FLOOR', 'HIDDEN'];

function setPattern(p: number, click = true, dir = 1) {
  pattern = ((p % 4) + 4) % 4;
  // a seized pattern is skipped on the dial
  if (activeCh?.lockout === pattern && mode !== 'title') pattern = (((pattern + dir) % 4) + 4) % 4;
  $('dialName').textContent = PATTERNS[pattern].name;
  ($('dialKnob') as unknown as SVGGElement).style.transform = `rotate(${-135 + pattern * 90}deg)`;
  const marks = $('dialMarks').children;
  for (let i = 0; i < marks.length; i++) (marks[i] as SVGGElement).style.opacity = i === pattern ? '1' : activeCh?.lockout === i ? '0.12' : '0.45';
  if (click) { audio.dial(); buzz(8); }
}

function toast(text: string, warn = false, ms = 1800) {
  toastEl.textContent = text;
  toastEl.className = warn ? 'warn' : '';
  toastEl.hidden = false;
  introEl.hidden = true;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toastEl.classList.add('out'); toastTimer = window.setTimeout(() => (toastEl.hidden = true), 400); }, ms);
}

function showIntro() {
  const s = SHIFTS[shiftIdx];
  introEl.innerHTML = '';
  const sm = document.createElement('small');
  sm.textContent = `SHIFT ${s.id} OF ${SHIFTS.length}`;
  introEl.append(sm, document.createTextNode(s.log));
  if (activeCh) {
    const c = document.createElement('strong');
    c.textContent = `CHALLENGE · ${activeCh.name} ×${activeCh.mult.toFixed(2)}`;
    const b = document.createElement('em');
    b.textContent = activeCh.brief;
    introEl.append(c, b);
  }
  if (!save.seenHelp) {
    const em = document.createElement('em');
    em.textContent = aim.touch ? 'KEEP BOTH THUMBS BELOW THE MACHINE. RIGHT: DRAG TO AIM AND SPRAY. LEFT: SLIDE THE LEVER UP FOR MORE PRESSURE. HOLD THE AIM STILL TO MOVE IN CLOSE.' : 'HOLD TO SPRAY. HOLD STILL TO MOVE IN CLOSE. TAP THE DIAL TO CHANGE PATTERN.';
    introEl.append(em);
  }
  introEl.className = '';
  introEl.hidden = false;
  toastEl.hidden = true;
  clearTimeout(introTimer);
  introTimer = window.setTimeout(() => { introEl.classList.add('out'); introTimer = window.setTimeout(() => (introEl.hidden = true), 500); }, save.seenHelp ? 4200 : 8000);
}

function showCard() {
  const r = report!;
  const o = settle(save, shiftIdx, r, activeCh?.id ?? null);
  storeSave(save);
  fillCard(o, r, shiftIdx);
  boardAfterShift(SHIFTS[shiftIdx].id, !r.tripped);
  wallet();
  audio.stamp(r.tripped ? 0 : o.score.grade);
  buzz(r.tripped ? [40, 60, 40] : 25);
  mode = 'result';
}

function syncChrome() {
  const playing = mode === 'play' || mode === 'opening';
  hud.hidden = !(playing || mode === 'inspect' || mode === 'trip');
  $('done').hidden = $('dial').hidden = mode !== 'play';
  $('trig').hidden = mode !== 'play' || !aim.touch;
  zoomEl.hidden = mode !== 'play';
  $('fsBtn').hidden = mode !== 'title' || standalone || (!canFull && !iOS);
  $('fullBtn').hidden = standalone || (!canFull && !iOS);
  if (mode !== 'title') $('fsHint').hidden = true;
  $('jogs').hidden = mode !== 'play' || !aim.touch;
  if (mode !== 'play') { aim.down = false; thumbDown = false; pointers.clear(); }
  syncSpray();
  titleUi.hidden = mode !== 'title';
  // a brand-new operator goes straight to the machine; the shop opens after the first shift
  const seasoned = save.career.plays > 0 || currentShift(save) > 0 || !!save.best[1];
  $('nav').hidden = !seasoned;
  $('wallet').hidden = mode !== 'title' || !seasoned;
  zoneBar.hidden = !(mode === 'play' && kit.light >= 1);
  lampBtn.hidden = !(mode === 'play' && kit.light >= 2);
  chalEl.hidden = !(activeCh && (mode === 'play' || mode === 'inspect'));
  hud.classList.toggle('zones', !zoneBar.hidden);
  $('tap').textContent = `SHIFT ${SHIFTS[shiftIdx].id} OF ${SHIFTS.length}  ·  TAP TO LIFT THE LID`;
  if (mode !== 'result') card.hidden = true;
}

// ----------------------------------------------------------------- game flow
function loadShift(i: number) {
  shiftIdx = i;
  const s = SHIFTS[i];
  if (!art || art.base.dataset.deep !== String(!!s.deep)) {
    art = paintArt(Math.min(2, Math.max(1, (window.devicePixelRatio || 1))), !!s.deep);
    art.base.dataset.deep = String(!!s.deep);
    R.setArt(art);
  }
  kit = loadout(save);
  sim = new Sim(s, kit.sim);
  report = null; inspect = null; blackout = 0; showPct = false; reach = 0; rakeCd = 0; dry = false;
  R.rakeT = Infinity;
  last.clock = last.gal = last.pct = last.status = last.zones = ''; last.moist = -1;
  chalEl.textContent = activeCh ? activeCh.name : '';
  if (activeCh?.lockout === pattern) setPattern(pattern + 1, false);
  else setPattern(pattern, false);
  moistEl.hidden = statusEl.hidden = pctEl.hidden = true;
  audio.setPower(true);
}

/** Start (or switch to) a shift: the lid comes down if it is up, then lifts on the new mess. */
function go(i: number, ch: string | null = null) {
  activeCh = challenge(ch);
  closeSheets();
  if (mode === 'title') { loadShift(i); mode = 'opening'; audio.lid(true); showIntro(); }
  else { pendingShift = i; mode = 'closing'; audio.lid(false); }
  syncChrome();
}

function finish() {
  if (mode !== 'play' || !sim) return;
  sim.computeStats();
  report = makeReport(sim, false);
  insDirt = sim.dirtField();
  R.prepareInspection(sim);
  inspect = { t: 0, beamX: 390, beamY: 240, dark: 0, found: 0 };
  mode = 'inspect';
  audio.flashlight();
  syncChrome();
}

function makeReport(s: Sim, tripped: boolean): Report {
  return { zones: s.zonePct.slice(), gallons: s.gallons, minutes: s.elapsed / s.shift.secPerMin, tripped, peakMoisture: s.peakMoisture, clogs: s.clogCount };
}

function handleEvents(s: Sim) {
  for (const e of s.events) {
    if (e === 'knock') { audio.knock(); buzz(12); }
    else if (e === 'clog') { audio.clog(); buzz([30, 40, 30]); }
    else if (e === 'unclog') { audio.unclog(); buzz(20); toast('DRAIN CLEAR'); }
    else if (e === 'trip') { audio.trip(); buzz([80, 40, 120]); mode = 'trip'; tripT = 0; syncChrome(); }
    else if (e.startsWith('zone:')) {
      audio.tick(); buzz(15); showPct = true;
      toast(`${ZONE_NAMES[+e.slice(5)]} 100%`);
    }
  }
  s.events.length = 0;
}

function updateHud(s: Sim) {
  const min = s.elapsed / s.shift.secPerMin, c = clockText(min);
  if (c !== last.clock) { clockEl.textContent = last.clock = c; clockEl.classList.toggle('late', min >= 20); }
  const cap = activeCh?.ration ? activeCh.ration * s.shift.parGal : 0;
  const g = s.gallons.toFixed(1) + (cap ? `/${cap.toFixed(1)}` : '');
  if (g !== last.gal) { last.gal = g; galEl.firstChild!.textContent = g + ' '; galEl.classList.toggle('low', !!cap && s.gallons > cap * 0.8); }
  if (cap && !dry && s.gallons >= cap) { dry = true; toast('SUPPLY SHUT OFF', true, 2600); audio.clog(); buzz([30, 40, 30]); }
  if (kit.light >= 1) {
    const z = s.zonePct.map((v) => Math.floor(v + 0.05)).join(',');
    if (z !== last.zones) {
      last.zones = z;
      zoneBar.innerHTML = '';
      for (let k = 1; k <= 6; k++) {
        const v = Math.floor(s.zonePct[k] + 0.05), li = document.createElement('li'), b = document.createElement('b');
        li.textContent = ZONE_SHORT[k]; b.textContent = String(v);
        li.className = v >= 100 ? 'full' : k === 6 ? 'opt' : '';
        li.append(b); zoneBar.append(li);
      }
    }
  }
  if (kit.light >= 2) {
    lampBtn.disabled = rakeCd > 0;
    lampRing.style.setProperty('--p', String(1 - rakeCd / RAKE_CD));
  }
  const m = Math.round(s.moisture * 100);
  if (m !== last.moist) {
    last.moist = m;
    moistEl.hidden = m <= 0;
    moistBar.style.width = m + '%';
    moistEl.classList.toggle('hot', m >= 60);
  }
  const st = s.clogged ? 'DRAIN CLOGGED' : '';
  if (st !== last.status) { last.status = st; statusEl.textContent = st; statusEl.hidden = !st; }
  if (showPct) {
    const p = Math.floor(s.cleanPct) + '%';
    if (p !== last.pct) { last.pct = p; pctEl.textContent = p; pctEl.hidden = false; }
  }
}

const RAKE_CD = 20;
function rake() {
  if (mode !== 'play' || !sim || paused || kit.light < 2 || rakeCd > 0) return;
  sim.computeStats();
  R.startRake(sim);
  rakeCd = RAKE_CD;
  audio.flashlight();
}

function updateNozzle(dt: number, active: boolean) {
  const sp = Math.hypot(aim.x - aim.px, aim.y - aim.py) / Math.max(dt, 1e-3);
  aim.speed += (sp - aim.speed) * Math.min(1, dt * 10);
  aim.px = aim.x; aim.py = aim.y;
  const firing = active && aim.down && !dry;
  // holding still walks the nozzle in close; sweeping backs it off
  const want = !firing ? 0 : aim.speed < 110 ? 1 : aim.speed > 300 ? 0 : -1;
  if (want === 1) reach = Math.min(1, reach + dt / kit.walkIn);
  else if (want === 0) reach = Math.max(0, reach - dt / ((firing ? 0.45 : 0.3) * kit.backOff));
  const e = reach * reach * (3 - 2 * reach);
  noz.tx += (aim.x - noz.tx) * Math.min(1, dt * 30);
  noz.ty += (aim.y - noz.ty) * Math.min(1, dt * 30);
  // The simulation works from where the nozzle really is (it walks in close when held still)...
  const hx = NOZZLE_HOME.x, hy = NOZZLE_HOME.y;
  const dx = hx - noz.tx, dy = hy - noz.ty, dl = Math.hypot(dx, dy) || 1;
  const fx = hx - dx * 0.12, fy = hy - dy * 0.12;
  const nearD = Math.min(dl, kit.nearD);
  const nx = noz.tx + (dx / dl) * nearD, ny = noz.ty + (dy / dl) * nearD;
  const vgx = lerp(fx, nx, e), vgy = lerp(fy, ny, e);
  const va = Math.atan2(noz.ty - vgy, noz.tx - vgx), vs = lerp(1, 0.6, e);
  const vl = Math.min(NOZ.tip * vs, Math.hypot(noz.tx - vgx, noz.ty - vgy) - 30);
  spray.nx = vgx + Math.cos(va) * vl; spray.ny = vgy + Math.sin(va) * vl;
  // ...but the hand is drawn below the front edge, so nothing ever covers the machine.
  const jit = firing ? 1.2 : 0;
  const gx = clamp(hx + (noz.tx - 410) * 0.3, 470, 760) + (Math.random() - 0.5) * jit;
  const gy = hy + 16 - e * 22 + (Math.random() - 0.5) * jit;
  noz.gx += (gx - noz.gx) * Math.min(1, dt * 18);
  noz.gy += (gy - noz.gy) * Math.min(1, dt * 18);
  noz.scale = lerp(0.9, 0.96, e);
  noz.angle = Math.atan2(noz.ty - noz.gy, noz.tx - noz.gx);
  const tl = Math.min(NOZ.tip * noz.scale, Math.hypot(noz.tx - noz.gx, noz.ty - noz.gy) - 30);
  noz.tipX = noz.gx + Math.cos(noz.angle) * tl;
  noz.tipY = noz.gy + Math.sin(noz.angle) * tl;
  noz.firing = firing;
  noz.pattern = pattern;
  noz.visible += ((active ? 1 : 0) - noz.visible) * Math.min(1, dt * 6);
  spray.on = firing;
  spray.tx = noz.tx; spray.ty = noz.ty;
  spray.hn = lerp(300, kit.nearH, e);
  spray.pattern = pattern;
  spray.pressure = noz.pressure = aim.pressure;
  noz.reticle += ((active && aim.touch ? 1 : 0) - noz.reticle) * Math.min(1, dt * 8);
}

const idle = { spray: { firing: false, pattern: 0 as 0 | 1 | 2 | 3, intensity: 0, steel: 0, paint: 0, rubber: 0, concrete: 0, water: 0, gunk: 0, sizzle: 0 }, drainFlow: 0, floorDrainFlow: 0, clogged: false, backup: 0 };

let lastT = 0, slow = 0, frames = 0;
const lockQ = new URLSearchParams(location.search).has('hq');
const perf = { sim: 0, draw: 0, n: 0 };
function frame(now: number) {
  requestAnimationFrame(frame);
  let dt = (now - lastT) / 1000;
  lastT = now;
  if (!(dt > 0) || dt > 0.25) dt = 1 / 60;
  if (paused) dt = 0;
  time += dt;

  if (mode === 'opening') { lid = Math.min(1, lid + dt / 1.1); if (lid >= 1) { mode = 'play'; syncChrome(); } }
  else if (mode === 'closing') {
    lid = Math.max(0, lid - dt / 0.7);
    if (lid <= 0) {
      if (pendingShift >= 0) { loadShift(pendingShift); pendingShift = -1; mode = 'opening'; audio.lid(true); showIntro(); }
      else { sim = null; mode = 'title'; }
      syncChrome();
    }
  }

  updateCamera(dt);
  updateNozzle(dt, mode === 'play' && !paused);
  if (sim && dt > 0 && (mode === 'play' || mode === 'inspect' || mode === 'trip' || mode === 'result')) {
    if (mode !== 'play') spray.on = false;
    const t0 = performance.now();
    sim.step(dt, spray);
    perf.sim += performance.now() - t0; perf.n++;
    if (mode === 'play') { rakeCd = Math.max(0, rakeCd - dt); handleEvents(sim); updateHud(sim); } else sim.events.length = 0;
    const h = sim.hit;
    idle.spray.firing = spray.on;
    idle.spray.pattern = pattern as 0 | 1 | 2 | 3;
    idle.spray.intensity = clamp(h.strength / PATTERNS[pattern].power);
    idle.spray.steel = h.steel; idle.spray.paint = h.paint; idle.spray.rubber = h.rubber; idle.spray.concrete = h.concrete;
    idle.spray.water = h.water; idle.spray.gunk = h.gunk; idle.spray.sizzle = clamp(h.motor * 3);
    idle.drainFlow = sim.drainFlow; idle.floorDrainFlow = sim.floorDrainFlow; idle.clogged = sim.clogged; idle.backup = sim.backup;
  } else {
    idle.spray.firing = false; idle.drainFlow = idle.floorDrainFlow = idle.backup = 0; idle.clogged = false;
  }
  audio.update(dt, idle);

  if (mode === 'inspect' && inspect && sim) {
    const SWEEP = 4.4;
    inspect.t += dt;
    const u = clamp(inspect.t / SWEEP), eu = u * u * (3 - 2 * u);
    inspect.beamX = 390 - 262 * Math.cos(eu * Math.PI * 4);
    inspect.beamY = lerp(250, 800, eu) + 26 * Math.sin(eu * Math.PI * 8);
    inspect.dark = clamp(inspect.t / 0.35) * clamp((SWEEP + 0.7 - inspect.t) / 0.6);
    insTick -= dt;
    if (insDirt && insTick <= 0 && u < 1) {
      const i = ((inspect.beamY / 2) | 0) * (W / 2) + ((inspect.beamX / 2) | 0);
      if (insDirt[i] > 0.4 || insDirt[i + 9] > 0.4 || insDirt[i - 9] > 0.4) { audio.outline(); insTick = 0.16; }
    }
    if (inspect.t > SWEEP + 0.8) showCard();
  }
  if (mode === 'trip') {
    tripT += dt;
    blackout = tripT < 1.1 ? (Math.sin(tripT * 47) * Math.sin(tripT * 31) > 0 ? 0.82 : 0.12 + tripT * 0.2) : 0.84;
    if (tripT > 2 && sim && !report) {
      report = makeReport(sim, true);
      showCard();
      syncChrome();
    }
  }

  const t1 = performance.now();
  R.draw({ sim, lid, nozzle: noz, inspect: mode === 'inspect' || (mode === 'result' && !report?.tripped) ? inspect : null, blackout, time, dt });
  perf.draw += performance.now() - t1;

  // step the render resolution down if the device cannot hold the frame rate
  if (mode === 'play' && !paused) {
    frames++;
    if (dt > 0.024) slow++;
    if (frames >= 150) {
      if (slow > 60 && R.quality > 0.55 && !lockQ) { R.quality -= 0.25; layout(); }
      frames = slow = 0;
    }
  }
}

// ----------------------------------------------------------------------- input
const pointers = new Map<number, { x: number; y: number; t: number }>();
let twistRef = 0;
const twistAngle = () => {
  const [a, b] = [...pointers.values()];
  return Math.atan2(b.y - a.y, b.x - a.x);
};
/** Two fingers on the machine: spread to zoom, or twist to jog the wheel, whichever they start doing. */
const two = { kind: '' as '' | 'pinch' | 'twist', d0: 1, z0: 1, px: 0, py: 0 };
const pair = () => {
  const [a, b] = [...pointers.values()];
  return { d: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
};
function jog(dir: number) {
  if (mode !== 'play' || !sim || paused) return;
  if (sim.jog(dir)) { audio.jog(); buzz(18); R.jogGlow = 1; R.jogDir = dir; }
}
function setAim(e: PointerEvent) {
  const p = R.toWorld(e.clientX, e.clientY);
  aim.x = clamp(p.x, 0, W); aim.y = clamp(p.y, 0, H);
}
/** Two-thumb touch: the right thumb drags the aim mark like a trackpad, so no finger covers the work. */
const trig = $('trig');
function touchMode() {
  if (aim.touch) return;
  aim.touch = true;
  trig.hidden = mode !== 'play';
  $('jogs').hidden = mode !== 'play';
}
if (matchMedia('(pointer: coarse)').matches) touchMode();
function dragAim(e: PointerEvent, p: { x: number; y: number; t: number }) {
  const a = R.toWorld(p.x, p.y), b = R.toWorld(e.clientX, e.clientY);
  const dt = Math.max(1, e.timeStamp - p.t), sp = (Math.hypot(e.clientX - p.x, e.clientY - p.y) / dt) * 1000;
  const gain = 1.7 + 2.6 * clamp((sp - 100) / 600); // slow is precise; a short flick below the machine crosses it
  aim.x = clamp(aim.x + (b.x - a.x) * gain, 30, W - 30);
  aim.y = clamp(aim.y + (b.y - a.y) * gain, 60, 940);
}
cv.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.start();
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  try { cv.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
  if (e.pointerType === 'touch') touchMode();
  if (mode === 'title') {
    // a phone goes full screen the first time the lid comes up
    if (e.pointerType === 'touch' && canFull && !standalone && !fsAsked) { fsAsked = true; goFull(true); }
    go(shiftIdx);
    return;
  }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp });
  if (e.pointerType === 'touch') {
    thumbDown = pointers.size === 1;
    syncSpray();
    if (pointers.size === 2) {
      twistRef = twistAngle();
      const q = pair(), w = R.toWorld(q.mx, q.my);
      Object.assign(two, { kind: '', d0: q.d, z0: cam.zt, px: w.x, py: w.y });
    }
    return;
  }
  if (pointers.size === 1) { setAim(e); aim.px = aim.x; aim.py = aim.y; aim.pressure = 1; aim.down = true; }
});
cv.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') { mouse.x = e.clientX; mouse.y = e.clientY; mouse.inside = true; }
  const p = pointers.get(e.pointerId);
  if (!p) { if (e.pointerType === 'mouse') setAim(e); return; }
  if (pointers.size === 1) e.pointerType === 'touch' ? dragAim(e, p) : setAim(e);
  p.x = e.clientX; p.y = e.clientY; p.t = e.timeStamp;
  if (pointers.size === 2 && mode === 'play' && !paused) {
    const q = pair();
    let d = twistAngle() - twistRef;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    if (!two.kind) two.kind = Math.abs(Math.log(q.d / two.d0)) > 0.12 ? 'pinch' : Math.abs(d) > 0.3 ? 'twist' : '';
    if (two.kind === 'pinch') {
      // the point first pinched stays under the fingers, so a pinch also pans
      const z = clamp(two.z0 * (q.d / two.d0), 1, ZOOM_MAX), c = R.centreFor(z, two.px, two.py, q.mx, q.my);
      cam.z = cam.zt = z; cam.x = cam.xt = c.x; cam.y = cam.yt = c.y;
    } else if (two.kind === 'twist' && Math.abs(d) > 0.36) { jog(d > 0 ? 1 : -1); twistRef = twistAngle(); }
  }
});
cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') mouse.inside = false; });
cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (mode !== 'play' || paused) return;
  // a trackpad pinch arrives as a wheel with ctrl held
  const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0018));
  zoomTo(cam.zt * f, e.clientX, e.clientY, true);
}, { passive: false });
const lift = (e: PointerEvent) => {
  pointers.delete(e.pointerId);
  if (e.pointerType !== 'touch') aim.down = false;
  else if (thumbDown || pointers.size === 0) { thumbDown = false; syncSpray(); }
};
cv.addEventListener('pointerup', lift);
cv.addEventListener('pointercancel', lift);

// Spraying on touch: the right thumb on the machine sprays the lowest stream while it aims;
// the left thumb on the pressure lever adds power, higher is harder.
const LOW = 0.35;
let trigId = -1, trigP = 0, thumbDown = false;
const trigKnob = $('trigKnob'), trigPsi = $('trigPsi'), lever = trig.querySelector<HTMLElement>('.lever')!;
function syncSpray() {
  const lev = trigId !== -1, on = (lev || thumbDown) && mode === 'play' && !paused;
  if (aim.touch) { aim.down = on; aim.pressure = lev ? trigP : LOW; }
  const p = on ? aim.pressure : 0;
  lever.style.setProperty('--p', String(lev ? (trigP - LOW) / (1 - LOW) : 0));
  trig.classList.toggle('on', on);
  trig.classList.toggle('boost', on && lev);
  trig.classList.toggle('held', lev);
  trigPsi.textContent = on ? `${Math.round((300 + 1200 * p) / 10) * 10} PSI` : 'IDLE';
}
function setTrig(e: PointerEvent) {
  const r = trig.querySelector('.rail')!.getBoundingClientRect(), k = trigKnob.offsetHeight;
  trigP = LOW + (1 - LOW) * clamp((r.bottom - k / 2 - e.clientY) / Math.max(1, r.height - k));
  syncSpray();
}
trig.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.start();
  if (trigId !== -1) return;
  trigId = e.pointerId;
  try { trig.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
  buzz(8);
  setTrig(e);
});
trig.addEventListener('pointermove', (e) => { if (e.pointerId === trigId) setTrig(e); });
const release = (e: PointerEvent) => { if (e.pointerId === trigId) { trigId = -1; syncSpray(); } };
trig.addEventListener('pointerup', release);
trig.addEventListener('pointercancel', release);
cv.addEventListener('contextmenu', (e) => e.preventDefault());
for (const ev of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick'])
  document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
// Safari on a Mac: trackpad pinch
type Gesture = Event & { scale: number; clientX: number; clientY: number };
let gestureZ = 1;
document.addEventListener('gesturestart', () => { gestureZ = cam.zt; });
document.addEventListener('gesturechange', (e) => {
  const ge = e as Gesture;
  if (aim.touch || mode !== 'play' || paused || !ge.scale) return;
  zoomTo(gestureZ * ge.scale, ge.clientX ?? R.vw / 2, ge.clientY ?? R.vh / 2, true);
});
document.addEventListener('touchmove', (e) => { if (!(e.target as HTMLElement).closest?.('.panel')) e.preventDefault(); }, { passive: false });
let lastTouchEnd = 0;
document.addEventListener('touchend', (e) => { const n = Date.now(); if (n - lastTouchEnd < 320) e.preventDefault(); lastTouchEnd = n; }, { passive: false });

window.addEventListener('keydown', (e) => {
  if (e.repeat || (e.target as HTMLElement).closest?.('input')) return;
  const k = e.key.toLowerCase();
  if (k === 'q') jog(-1);
  else if (k === 'e') jog(1);
  else if (k >= '1' && k <= '4' && mode === 'play') { if (activeCh?.lockout === +k - 1) toast(`${PATTERNS[+k - 1].name} IS OUT`, true); else setPattern(+k - 1); }
  else if (k === ' ' && mode === 'play') { e.preventDefault(); setPattern(pattern + 1); }
  else if (k === 'l' && mode === 'play') rake();
  else if ((k === '=' || k === '+') && mode === 'play') zoomStep(1.5);
  else if ((k === '-' || k === '_') && mode === 'play') zoomStep(1 / 1.5);
  else if (k === '0' && mode === 'play') { zoomTo(1, R.vw / 2, R.vh / 2); audio.dial(); }
  else if (k === 'f' && !e.metaKey && !e.ctrlKey) goFull();
  else if (k === 'escape' && mode === 'play') openMenu(!paused);
  else if (k === 'enter' && mode === 'title') { audio.start(); go(shiftIdx); }
});

function openMenu(open: boolean) {
  paused = open;
  menu.hidden = !open;
  aim.down = false;
  if (open) { thumbDown = false; trigId = -1; }
  syncSpray();
  $('soundBtn').textContent = save.muted ? 'SOUND OFF' : 'SOUND ON';
  if (!open) lastT = performance.now();
}

$('jogL').addEventListener('click', () => { audio.start(); jog(-1); });
$('jogR').addEventListener('click', () => { audio.start(); jog(1); });
$('dial').addEventListener('click', () => { audio.start(); setPattern(pattern + 1); });
$('done').addEventListener('click', () => { audio.ui(); finish(); });
$('menuBtn').addEventListener('click', () => { audio.start(); audio.ui(); if (mode === 'play') openMenu(true); });
$('logBtn').addEventListener('click', () => { audio.start(); audio.ui(); openLog(); });
$('benchBtn').addEventListener('click', () => { audio.start(); audio.ui(); openBench(); });
$('careerBtn').addEventListener('click', () => { audio.start(); audio.ui(); openCareer(); });
$('boardBtn').addEventListener('click', () => { audio.start(); audio.ui(); openBoard(); });
lampBtn.addEventListener('click', () => { audio.start(); rake(); });
$('zoomIn').addEventListener('click', () => { audio.start(); zoomStep(1.5); });
$('zoomOut').addEventListener('click', () => { audio.start(); zoomStep(1 / 1.5); });
zoomLvl.addEventListener('click', () => { audio.start(); zoomTo(1, R.vw / 2, R.vh / 2); audio.dial(); });
$('fsBtn').addEventListener('click', () => { audio.start(); audio.ui(); goFull(); });
document.addEventListener('fullscreenchange', syncFull);
document.addEventListener('webkitfullscreenchange', syncFull);
document.addEventListener('click', (e) => {
  const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
  if (!act) return;
  audio.start(); audio.ui();
  if (act === 'resume') openMenu(false);
  else if (act === 'restart') { openMenu(false); go(shiftIdx, activeCh?.id ?? null); }
  else if (act === 'log') { menu.hidden = true; openLog(mode === 'result' ? shiftIdx : -1); }
  else if (act === 'bench') openBench();
  else if (act === 'closeLog' || act === 'closeBench' || act === 'closeCareer' || act === 'closeBoard') { closeSheets(); if (paused) menu.hidden = false; syncChrome(); }
  else if (act === 'quit') { openMenu(false); activeCh = null; pendingShift = -1; mode = 'closing'; audio.lid(false); syncChrome(); }
  else if (act === 'full') goFull();
  else if (act === 'sound') { save.muted = !save.muted; audio.setMuted(save.muted); storeSave(save); $('soundBtn').textContent = save.muted ? 'SOUND OFF' : 'SOUND ON'; }
  else if (act === 'next') go(Math.min(SHIFTS.length - 1, shiftIdx + 1));
  else if (act === 'redo') go(shiftIdx, activeCh?.id ?? null);
});
document.addEventListener('visibilitychange', () => {
  audio.setSuspended(document.hidden);
  if (document.hidden && mode === 'play' && !paused) openMenu(true);
});
/** Room the top bar and the home indicator take, read from the CSS safe-area insets. */
const safe = document.createElement('div');
safe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom) 0';
document.body.append(safe);
function layout() {
  const cs = getComputedStyle(safe);
  R.inset = { top: 46 + (parseFloat(cs.paddingTop) || 0), bottom: parseFloat(cs.paddingBottom) || 0 };
  R.resize();
  R.setCamera(cam.z, cam.x, cam.y);
}
window.addEventListener('resize', layout);
window.addEventListener('orientationchange', () => setTimeout(layout, 200));

// ------------------------------------------------------------------------ boot
async function boot() {
  try {
    await Promise.all(['92px "Saira Stencil One"', '600 10px "Barlow Condensed"', '500 10px "Barlow Condensed"', '500 10px "IBM Plex Mono"'].map((f) => document.fonts.load(f)));
  } catch { /* fall back to system faces */ }
  const deep = !!SHIFTS[shiftIdx].deep;
  art = paintArt(Math.min(2, Math.max(1, window.devicePixelRatio || 1)), deep);
  art.base.dataset.deep = String(deep);
  R.setArt(art);
  R.setLook(lookOf(save.eq));
  layout();
  syncFull();
  // grades earned before Shop Credits existed still count toward milestones
  if (checkMilestones(save).got.length) storeSave(save);
  initScreens({
    save, audio,
    play: (i, ch) => { audio.start(); menu.hidden = true; paused = false; go(i, ch); },
    lookChanged: () => R.setLook(lookOf(save.eq)),
  });
  wallet();
  // bests set offline go up once the board can be reached
  syncBoard(save, () => storeSave(save)).catch(() => { /* try again after the next shift */ });
  setPattern(FLAT, false);
  syncChrome();
  requestAnimationFrame((t) => { lastT = t; requestAnimationFrame(frame); });
  if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => { /* offline support is optional */ });
  if (new URLSearchParams(location.search).has('debug'))
    (window as unknown as Record<string, unknown>).__swarf = {
      get sim() { return sim; }, get mode() { return mode; }, get noz() { return noz; }, get reach() { return reach; },
      go, finish, setPattern, jog, R, save, perf, rake, cam, zoomTo, get report() { return report; },
      // run the simulation ahead without drawing
      ff(sec: number, sp?: SprayInput) { for (let t = 0; t < sec && sim; t += 1 / 60) sim.step(1 / 60, sp ?? { ...spray, on: false }); },
    };
}
boot();
