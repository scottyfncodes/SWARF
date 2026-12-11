/**
 * Progression screens: shift detail and challenges, the workbench (equipment
 * and sprayer), the career summary and the end-of-shift score card. Rules live
 * in progress.ts and score.ts; this module only presents and dispatches.
 */
import type { AudioEngine } from './audio';
import { Board, BoardError, readBoard, syncBoard, unsent } from './board';
import { ZONE_NAMES } from './geom';
import { paintIcon, restFlair, stepFlair } from './flair';
import { drawNozzle } from './nozzle';
import {
  CHALLENGES, COSMETICS, Cosmetic, LEVEL_REQ, MILESTONES, Outcome, SETS, SLOTS, SLOT_NAMES, Slot, UPGRADES, UpId,
  buyCosmetic, buySet, buyUpgrade, careerScore, challengeOpen, collected, cosState, cosmetic, equip, equipSet, fitUpgrade,
  isCleared, lookOf, medalCount, nextLevel, owned, fitted, reqMet, reqText, setQuote, wearing,
} from './progress';
import { SaveData, storeSave, unlocked } from './save';
import { MAX, MEDALS, PARTS, PART_NAMES, TIERS, targets } from './score';
import { GRADES, Report, SHIFTS, clockText } from './shifts';

// ------------------------------------------------------------------ helpers
type Kid = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const k of kids) if (k !== null && k !== undefined && k !== false) e.append(k);
  return e;
}
const svg = (markup: string, cls = 'ico') => {
  const s = h('span', cls);
  s.innerHTML = markup;
  return s;
};
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.85 6.05 6.65.82-4.9 4.6 1.27 6.58L12 17.4l-5.87 3.25 1.27-6.58-4.9-4.6 6.65-.82z"/></svg>';
export function stars(n: number, cls = 'stars') {
  const s = h('span', cls);
  s.setAttribute('aria-label', `${n} of 3 stars`);
  for (let i = 0; i < 3; i++) s.append(svg(STAR, i < n ? 'st on' : 'st'));
  return s;
}

const MEDAL_ICON: Record<string, string> = {
  water: '<path d="M12 4.5c3 4 5 6.8 5 9.3a5 5 0 0 1-10 0c0-2.5 2-5.3 5-9.3z"/>',
  clock: '<circle cx="12" cy="12.5" r="6.5"/><path d="M12 9v4l2.6 1.6M10 3.5h4"/>',
  corners: '<path d="M5 9V5h4M15 5h4v4M19 15v4h-4M9 19H5v-4"/>',
  shopclean: '<path d="M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z"/>',
};
export function medalBadge(id: string, on: boolean) {
  const m = MEDALS.find((x) => x.id === id)!;
  const b = svg(`<svg viewBox="0 0 24 24" aria-hidden="true">${MEDAL_ICON[id]}</svg>`, 'medal' + (on ? ' on' : ''));
  b.title = `${m.name}: ${m.desc}`;
  return b;
}

const UP_ICON: Record<UpId, string> = {
  head: '<circle cx="12" cy="13" r="7"/><path d="M12 13l4-4M8 20h8"/>',
  flow: '<path d="M12 4c3 4 5 6.6 5 9a5 5 0 0 1-10 0c0-2.4 2-5 5-9z"/><path d="M8.5 15h7"/>',
  wand: '<path d="M4 20l11-11M15 9l2-5 3 3-5 2M6 14l4 4"/>',
  doser: '<path d="M9 3h6M10 3v4l-4 5v8h12v-8l-4-5V3"/><path d="M6 15h12"/>',
  drain: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="4"/><path d="M12 4.5v3M12 16.5v3M4.5 12h3M16.5 12h3"/>',
  light: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z"/>',
};
const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

export interface ScreenHooks {
  save: SaveData;
  audio: AudioEngine;
  /** start a shift, optionally under a challenge */
  play: (shiftIdx: number, challengeId: string | null) => void;
  /** the equipped sprayer changed */
  lookChanged: () => void;
}
let H: ScreenHooks;
const persist = () => storeSave(H.save);

export function initScreens(hooks: ScreenHooks) {
  H = hooks;
  for (const b of document.querySelectorAll<HTMLButtonElement>('#bench .tabs button'))
    b.addEventListener('click', () => { H.audio.ui(); benchTab(b.dataset.tab as 'equip' | 'sprayer'); });
  $('pvAct').addEventListener('click', sprayAction);
  window.addEventListener('resize', () => { if (!$('bench').hidden && !$('sprayTab').hidden) paintStage(); });
  $('preview').addEventListener('pointerdown', shakeStage);
  $('bdSign').addEventListener('submit', (e) => { e.preventDefault(); signBoard(); });
  $<HTMLInputElement>('bdName').addEventListener('input', () => { $('bdNote').classList.remove('bad'); $('bdNote').textContent = SIGN_NOTE; });
  $('bdWho').addEventListener('click', () => { H.audio.ui(); showSign(true); });
  $('scoreRank').addEventListener('click', () => { H.audio.ui(); openBoard(rankShift); });
  const tabs = $('bdTabs');
  tabs.append(tabBtn(0, 'CAREER'), h('span', 'lbl', 'SHIFT'));
  for (const s of SHIFTS) tabs.append(tabBtn(s.id, String(s.id)));
}

/** Shop Credits on hand, everywhere they are shown. */
export function wallet() {
  for (const el of document.querySelectorAll('.crNum')) el.textContent = fmt(H.save.credits);
  $('benchDot').hidden = !anythingToBuy();
}

function anythingToBuy() {
  const d = H.save;
  if (UPGRADES.some((u) => { const n = nextLevel(d, u.id); return n && n.open && n.afford; })) return true;
  return COSMETICS.some((c) => cosState(d, c) === 'buy' && c.cost <= d.credits);
}

const SHEETS = ['log', 'bench', 'career', 'board'];
function sheet(id: string) {
  for (const s of SHEETS) $(s).hidden = s !== id;
}
export function closeSheets() {
  for (const s of SHEETS) $(s).hidden = true;
}

// =============================================================== shift log
export function openLog(detailIdx = -1) {
  sheet('log');
  if (detailIdx >= 0) showDetail(detailIdx);
  else showList();
}

function showList() {
  $('logView').hidden = false;
  $('detail').hidden = true;
  const list = $('logList'), d = H.save;
  list.innerHTML = '';
  SHIFTS.forEach((s, i) => {
    const open = unlocked(d, i), rec = d.rec[s.id], best = d.best[s.id];
    const b = h('button', 'row',
      h('span', 'n', String(s.id)),
      h('span', 't', s.log),
      rec?.score
        ? h('span', 'pb', h('b', '', fmt(rec.score)), stars(Math.min(3, rec.tier), 'stars sm'))
        : h('span', 'g' + (best && best.g >= 2 ? ' ok' : ''), best ? GRADES[best.g] : open ? 'OPEN' : 'LOCKED'),
    );
    if (rec?.tier === 4) b.classList.add('perfect');
    b.disabled = !open;
    b.onclick = () => { H.audio.ui(); showDetail(i); };
    list.append(h('li', '', b));
  });
  $('logSum').textContent = `CAREER ${fmt(careerScore(d))}`;
}

let chSel: string | null = null;
function showDetail(i: number) {
  const d = H.save, s = SHIFTS[i], rec = d.rec[s.id], t = targets(s), tier = rec?.tier ?? 0;
  $('logView').hidden = true;
  const v = $('detail');
  v.hidden = false;
  v.innerHTML = '';
  chSel = null;
  const back = h('button', 'back', '‹ SHIFTS');
  back.onclick = () => { H.audio.ui(); showList(); };

  const tg = h('ol', 'targets');
  ['BRONZE', 'SILVER', 'GOLD', 'PERFECT'].forEach((n, k) => {
    const reached = tier >= k + 1;
    tg.append(h('li', `t${k + 1}` + (reached ? ' on' : ''), h('small', '', n), h('b', '', k < 3 ? fmt(t[k]) : 'GOLD +'), k < 3 ? stars(k + 1, 'stars xs') : h('span', 'pf', 'PERFECT GRADE')));
  });

  const md = h('ul', 'medals');
  for (const m of MEDALS) {
    const on = !!rec?.medals.includes(m.id);
    md.append(h('li', on ? 'on' : '', medalBadge(m.id, on), h('span', '', h('b', '', m.name), h('small', '', m.desc))));
  }

  const best = d.best[s.id];
  const facts = h('dl', 'facts',
    h('dt', '', 'RECORD'), h('dd', '', rec?.score ? fmt(rec.score) : '—'),
    h('dt', '', 'BEST GRADE'), h('dd', '', best ? GRADES[best.g] : '—'),
    h('dt', '', 'PLAYS'), h('dd', '', String(rec?.plays ?? 0)),
    h('dt', '', 'PAR WATER'), h('dd', '', `${s.parGal.toFixed(1)} GAL`),
  );

  const cl = h('ul', 'challenges');
  const cleared = isCleared(d, s.id);
  for (const c of CHALLENGES) {
    const open = challengeOpen(d, c, s.id), done = !!rec?.ch.includes(c.id);
    const why = !reqMet(d, c.req) ? reqText(c.req) : !cleared ? 'PASS THIS SHIFT FIRST' : '';
    const b = h('button', 'ch' + (done ? ' done' : ''),
      h('span', 'cn', h('b', '', c.name), h('em', '', `×${c.mult.toFixed(2)}`)),
      h('small', '', open ? c.brief : why),
      done ? svg(CHECK, 'tick') : !open ? svg(LOCK, 'lock') : null,
    );
    b.disabled = !open;
    b.setAttribute('aria-pressed', 'false');
    b.onclick = () => {
      H.audio.ui();
      chSel = chSel === c.id ? null : c.id;
      for (const x of cl.querySelectorAll('button')) x.setAttribute('aria-pressed', 'false');
      if (chSel) b.setAttribute('aria-pressed', 'true');
      go.textContent = chSel ? `START · ${c.name} ×${c.mult.toFixed(2)}` : 'START SHIFT';
    };
    cl.append(h('li', '', b));
  }
  const nCh = rec?.ch.length ?? 0;
  const go = h('button', 'primary go', 'START SHIFT');
  go.onclick = () => { H.audio.ui(); closeSheets(); H.play(i, chSel); };

  v.append(
    back,
    h('h2', '', `SHIFT ${s.id}`),
    h('p', 'log', s.log),
    h('h3', '', 'TARGETS'), tg,
    facts,
    h('h3', '', `MASTERY ${rec?.medals.length ?? 0}/${MEDALS.length}`), md,
    h('h3', '', `CHALLENGES ${nCh}/${CHALLENGES.length}`), h('p', 'hint', 'Optional. Beat one for a score multiplier.'), cl,
    go,
  );
  v.scrollTop = 0;
  v.closest('.panel')!.scrollTop = 0;
}

// =============================================================== workbench
let tab: 'equip' | 'sprayer' = 'equip';
export function openBench(t: 'equip' | 'sprayer' = tab) {
  sheet('bench');
  benchTab(t);
  wallet();
}

function benchTab(t: 'equip' | 'sprayer') {
  tab = t;
  for (const b of document.querySelectorAll<HTMLButtonElement>('#bench .tabs button')) b.setAttribute('aria-selected', String(b.dataset.tab === t));
  $('equipTab').hidden = t !== 'equip';
  $('sprayTab').hidden = t !== 'sprayer';
  $('bench').dataset.tab = t;
  if (t === 'equip') buildEquip();
  else { pv = { ...H.save.eq }; pick = null; buildSprayer(); }
}

const upSel = new Map<UpId, number>();
function buildEquip() {
  const d = H.save, list = $('upList');
  list.innerHTML = '';
  for (const u of UPGRADES) {
    const own = owned(d, u.id), fit = fitted(d, u.id), next = nextLevel(d, u.id);
    // show what the next level does until the player picks otherwise
    const sel = Math.min(upSel.get(u.id) ?? (next ? next.lv : fit), own + 1, u.levels.length - 1);
    const pips = h('span', 'pips');
    for (let l = 1; l < u.levels.length; l++) pips.append(h('i', l <= own ? (l <= fit ? 'own fit' : 'own') : ''));
    const lv = h('div', 'lv');
    u.levels.forEach((name, l) => {
      const st = l <= own ? 'owned' : next && l === next.lv ? (next.open ? 'next' : 'locked') : 'locked';
      const c = h('button', `l ${st}` + (l === fit ? ' fit' : ''), h('b', '', name),
        h('small', '', l === fit ? 'FITTED' : l <= own ? 'OWNED' : st === 'next' ? `${fmt(u.costs[l - 1])} CR` : reqText(LEVEL_REQ[l]).replace('PASS ', '')));
      c.setAttribute('aria-pressed', String(l === sel));
      c.onclick = () => { H.audio.ui(); upSel.set(u.id, l); buildEquip(); };
      lv.append(c);
    });
    const fx = h('ul', 'fx');
    for (const e of u.effects(sel)) fx.append(h('li', e.bad ? 'minus' : '', e.t));
    if (sel === 0) fx.replaceChildren(h('li', 'stock', 'Stock. No change.'));
    let act: HTMLButtonElement;
    if (sel <= own) {
      act = h('button', 'act' + (sel === fit ? '' : ' go'), sel === fit ? 'FITTED' : sel === 0 ? 'FIT STOCK' : 'FIT THIS');
      act.disabled = sel === fit;
      act.onclick = () => { fitUpgrade(d, u.id, sel); persist(); H.audio.jog(); buildEquip(); };
    } else if (next && sel === next.lv) {
      act = h('button', 'act buy', !next.open ? reqText(next.req) : next.afford ? `BUY · ${fmt(next.cost)} CR` : `NEED ${fmt(next.cost)} CR`);
      act.disabled = !next.open || !next.afford;
      act.onclick = () => {
        if (!buyUpgrade(d, u.id)) return;
        persist(); H.audio.unlock(); wallet();
        upSel.set(u.id, next.lv);
        buildEquip();
        const card = list.querySelector(`[data-up=${u.id}]`);
        card?.classList.add('flash');
      };
    } else {
      act = h('button', 'act', 'BUY THE LEVEL BEFORE');
      act.disabled = true;
    }
    const li = h('li', 'up',
      h('div', 'uh', svg(`<svg viewBox="0 0 24 24" aria-hidden="true">${UP_ICON[u.id]}</svg>`, 'uico'), h('div', 'un', h('small', '', u.cat), h('b', '', u.name)), pips),
      h('p', 'blurb', u.blurb), lv, h('div', 'ufoot', fx, act),
    );
    li.dataset.up = u.id;
    list.append(li);
  }
  const lv = UPGRADES.reduce((a, u) => a + owned(d, u.id), 0), all = UPGRADES.reduce((a, u) => a + u.levels.length - 1, 0);
  $('equipSum').textContent = `${lv}/${all} LEVELS OWNED · FIT ANY OWNED LEVEL, STOCK INCLUDED`;
}

// ---------------------------------------------------------------- sprayer
let pv: Record<Slot, string>;
let slot: Slot | 'sets' = 'body';
let pick: string | null = null;

function buildSprayer() {
  const d = H.save;
  const chips = $('slots');
  chips.innerHTML = '';
  for (const s of [...SLOTS, 'sets'] as const) {
    const b = h('button', '', s === 'sets' ? 'SETS' : SLOT_NAMES[s]);
    b.setAttribute('aria-pressed', String(s === slot));
    b.onclick = () => { H.audio.ui(); slot = s; pick = null; pv = { ...d.eq }; buildSprayer(); };
    chips.append(b);
  }
  const grid = $('items');
  grid.innerHTML = '';
  if (slot === 'sets') {
    for (const st of SETS) {
      const q = setQuote(d, st), have = q.missing.length === 0, on = wearing(d.eq, st);
      const strip = h('span', 'strip');
      for (const s of SLOTS) { const id = st.items[s]; if (id) strip.append(swatch(cosmetic(id)!, true)); }
      const b = h('button', 'tile set' + (pick === st.id ? ' sel' : '') + (on ? ' eq' : ''),
        strip, h('b', '', st.name), h('small', '', on ? 'EQUIPPED' : have ? 'OWNED' : st.prestige ? 'EARNED, NOT BOUGHT' : !q.open ? (q.locked.length ? `${q.locked.length} LOCKED` : reqText(st.req!)) : `${fmt(q.cost)} CR · ${q.missing.length} PARTS`),
      );
      b.onclick = () => { H.audio.ui(); pick = st.id; pv = { ...d.eq, ...st.items }; buildSprayer(); };
      grid.append(h('li', '', b));
    }
  } else {
    for (const c of COSMETICS.filter((x) => x.slot === slot)) {
      const st = cosState(d, c), on = d.eq[c.slot] === c.id;
      const b = h('button', `tile ${st}` + (pick === c.id ? ' sel' : '') + (on ? ' eq' : '') + (c.prestige ? ' prestige' : ''),
        swatch(c), h('b', '', c.name),
        h('small', '', on ? 'EQUIPPED' : st === 'owned' ? 'OWNED' : st === 'buy' ? `${fmt(c.cost)} CR` : c.prestige ? 'PRESTIGE' : reqText(c.req!)),
        st === 'locked' ? svg(LOCK, 'lock') : on ? svg(CHECK, 'tick') : null,
      );
      b.onclick = () => { H.audio.ui(); pick = c.id; pv = { ...pv, [c.slot]: c.id }; buildSprayer(); };
      grid.append(h('li', '', b));
    }
  }
  $('collect').textContent = `COLLECTION ${collected(d)}/${COSMETICS.length}`;
  describePick();
  paintStage();
}

/** Hats, faces, charms and patterned skins get a little painting; plain parts a colour chip. */
const DRAWN: Slot[] = ['hat', 'face', 'charm'];
function swatch(c: Cosmetic, small = false) {
  if (c.style !== 'none' && (DRAWN.includes(c.slot) || (c.slot === 'body' && c.style))) {
    const cv = h('canvas', `sw art ${c.slot}${small ? ' mini' : ''}`);
    paintIcon(cv, c);
    return cv;
  }
  const s = h('i', `sw ${c.finish ?? 'satin'} ${c.style ?? ''}`);
  s.style.setProperty('--c', c.c);
  if (c.c2) s.style.setProperty('--c2', c.c2);
  return s;
}

function describePick() {
  const d = H.save, name = $('pvName'), meta = $('pvMeta'), act = $<HTMLButtonElement>('pvAct');
  act.className = '';
  act.disabled = false;
  if (!pick) {
    name.textContent = 'EQUIPPED';
    meta.textContent = 'Tap a part to try it on.';
    act.hidden = true;
    return;
  }
  act.hidden = false;
  const set = SETS.find((s) => s.id === pick);
  if (set) {
    const q = setQuote(d, set), on = wearing(d.eq, set);
    name.textContent = set.name;
    meta.textContent = set.prestige
      ? (q.missing.length ? `${set.blurb} Missing: ${q.missing.map((c) => `${c.name} (${c.prestige ? reqText(c.req!) : 'buy'})`).join(', ')}.` : set.blurb)
      : `${set.blurb}${q.missing.length ? ` ${q.missing.length} parts, 25% off as a set.` : ''}`;
    if (!q.missing.length) { act.textContent = on ? 'EQUIPPED' : 'EQUIP SET'; act.disabled = on; act.className = on ? '' : 'primary'; }
    else if (!q.open) { act.textContent = set.prestige ? 'EARNED, NOT BOUGHT' : q.locked.length ? `LOCKED: ${q.locked.map((c) => reqText(c.req!)).join(', ')}` : reqText(set.req!); act.disabled = true; }
    else { act.textContent = d.credits >= q.cost ? `BUY SET · ${fmt(q.cost)} CR` : `NEED ${fmt(q.cost)} CR`; act.disabled = d.credits < q.cost; act.className = 'buy'; }
    return;
  }
  const c = cosmetic(pick)!, st = cosState(d, c), on = d.eq[c.slot] === c.id;
  const finish = c.finish ? { satin: 'SATIN', matte: 'MATTE', metal: 'METALLIC', chrome: 'POLISHED' }[c.finish] : '';
  name.textContent = c.name;
  meta.textContent = [SLOT_NAMES[c.slot], finish, c.prestige ? `PRESTIGE · ${reqText(c.req!)}` : st === 'locked' ? `UNLOCK: ${reqText(c.req!)}` : ''].filter(Boolean).join(' · ') + (c.quip ? ` — ${c.quip}` : '');
  if (st === 'owned') { act.textContent = on ? 'EQUIPPED' : 'EQUIP'; act.disabled = on; act.className = on ? '' : 'primary'; }
  else if (st === 'buy') { act.textContent = d.credits >= c.cost ? `BUY · ${fmt(c.cost)} CR` : `NEED ${fmt(c.cost)} CR`; act.disabled = d.credits < c.cost; act.className = 'buy'; }
  else { act.textContent = c.prestige ? 'EARNED, NOT BOUGHT' : `LOCKED · ${reqText(c.req!)}`; act.disabled = true; }
}

function sprayAction() {
  const d = H.save;
  if (!pick) return;
  const set = SETS.find((s) => s.id === pick);
  let bought = false;
  if (set) {
    if (setQuote(d, set).missing.length) { if (!buySet(d, set.id)) return; bought = true; }
    equipSet(d, set.id);
  } else {
    const c = cosmetic(pick)!;
    if (cosState(d, c) === 'buy') { if (!buyCosmetic(d, c.id)) return; bought = true; }
    if (!equip(d, c.id)) return;
  }
  persist();
  bought ? H.audio.unlock() : H.audio.jog();
  H.lookChanged();
  wallet();
  pv = { ...d.eq };
  buildSprayer();
  const st = $('stage');
  st.classList.remove('flash'); void st.offsetWidth; st.classList.add('flash');
}

/** The sprayer on the bench: no hand, lit from above, against the pegboard. */
const STAGE_ROT = -0.24; // hung upright on the pegboard, as it is held in the shop
let stageBg: HTMLCanvasElement | null = null;
let stageFlair = restFlair(STAGE_ROT), stageRaf = 0, stageT = 0, kick = 0;
const moves = (look: ReturnType<typeof lookOf>) => look.face.style === 'googly' || look.hat.style === 'propeller' || (look.charm.style ?? 'none') !== 'none' || look.body.style === 'disco';

function paintStage() {
  const cv = $<HTMLCanvasElement>('preview');
  const r = cv.getBoundingClientRect();
  if (!r.width) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(r.width * dpr), ht = Math.round(r.height * dpr);
  if (cv.width !== w || cv.height !== ht || !stageBg) {
    cv.width = w; cv.height = ht;
    stageBg = document.createElement('canvas');
    stageBg.width = w; stageBg.height = ht;
    const b = stageBg.getContext('2d')!;
    b.fillStyle = '#17181a';
    b.fillRect(0, 0, w, ht);
    // pegboard
    const step = 22 * dpr;
    for (let y = step / 2; y < ht; y += step)
      for (let x = step / 2; x < w; x += step) {
        b.fillStyle = 'rgba(0,0,0,0.55)'; b.beginPath(); b.arc(x, y, 3.2 * dpr, 0, Math.PI * 2); b.fill();
        b.fillStyle = 'rgba(255,255,255,0.05)'; b.beginPath(); b.arc(x, y + 1.2 * dpr, 3.2 * dpr, 0, Math.PI); b.fill();
      }
  }
  const g = cv.getContext('2d')!;
  g.drawImage(stageBg, 0, 0);
  const spot = g.createRadialGradient(w * 0.52, ht * 0.35, 0, w * 0.52, ht * 0.4, Math.max(w, ht) * 0.7);
  spot.addColorStop(0, 'rgba(255,246,226,0.2)'); spot.addColorStop(0.5, 'rgba(255,246,226,0.05)'); spot.addColorStop(1, 'rgba(0,0,0,0.45)');
  g.fillStyle = spot;
  g.fillRect(0, 0, w, ht);
  // from the tip of the tallest hat down to the grip; the hose runs off the bottom
  const k = Math.min(ht / 300, w / 260), look = lookOf(pv);
  g.save();
  g.translate(w * 0.5, ht * 0.06 + 222 * k);
  g.rotate(STAGE_ROT);
  g.scale(k, k);
  drawNozzle(g, k, false, { look, hand: false, live: stageFlair });
  g.restore();
  const fade = g.createLinearGradient(0, ht * 0.8, 0, ht);
  fade.addColorStop(0, 'rgba(23,24,26,0)'); fade.addColorStop(1, 'rgba(23,24,26,0.95)');
  g.fillStyle = fade;
  g.fillRect(0, ht * 0.8, w, ht * 0.2);
  // keep the wobbly bits wobbling while the sprayer is on show
  if (moves(look) && !stageRaf && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    let last = performance.now();
    const tick = (now: number) => {
      stageRaf = 0;
      if ($('bench').hidden || $('sprayTab').hidden) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now; stageT += dt;
      kick *= Math.exp(-4 * dt);
      // a gentle sway on the hook, and a shove when the bench is tapped
      const ax = Math.sin(stageT * 1.7) * 260 + Math.sin(stageT * 23) * kick * 2600, ay = Math.cos(stageT * 2.3) * 180;
      stepFlair(stageFlair, dt, STAGE_ROT, ax, ay, 4 + kick * 30);
      paintStage();
    };
    stageRaf = requestAnimationFrame(tick);
  }
}
/** Tap the bench: the sprayer gets a shake. */
function shakeStage() { kick = 1; if (!stageRaf) paintStage(); }

// =================================================================== career
export function openCareer() {
  sheet('career');
  const d = H.save, c = d.career;
  const ups = UPGRADES.reduce((a, u) => a + owned(d, u.id), 0), allUps = UPGRADES.reduce((a, u) => a + u.levels.length - 1, 0);
  const stat = (label: string, v: string, big = false) => h('li', big ? 'big' : '', h('small', '', label), h('b', '', v));
  $('careerStats').replaceChildren(
    stat('CAREER SCORE', fmt(careerScore(d)), true),
    stat('CREDITS EARNED', fmt(d.earned), true),
    stat('SHIFTS WORKED', fmt(c.plays)),
    stat('PERFECT SHIFTS', fmt(c.perfects)),
    stat('BEST STREAK', fmt(c.bestStreak)),
    stat('MEDALS', `${medalCount(d)}/${MEDALS.length * SHIFTS.length}`),
    stat('UPGRADES', `${ups}/${allUps}`),
    stat('SPRAYER', `${collected(d)}/${COSMETICS.length}`),
  );
  const tb = $('careerTable');
  tb.innerHTML = '';
  for (const s of SHIFTS) {
    const r = d.rec[s.id], md = h('span', 'mds');
    for (const m of MEDALS) md.append(medalBadge(m.id, !!r?.medals.includes(m.id)));
    tb.append(h('li', r?.tier === 4 ? 'perfect' : '', h('span', 'n', String(s.id)), h('b', '', r?.score ? fmt(r.score) : '—'), stars(Math.min(3, r?.tier ?? 0), 'stars sm'), md, h('small', '', `${r?.ch.length ?? 0}/${CHALLENGES.length}`)));
  }
  const ml = $('milestones');
  ml.innerHTML = '';
  for (const m of MILESTONES) {
    const got = c.milestones.includes(m.id);
    const gives = COSMETICS.filter((x) => x.prestige && 'milestone' in (x.req ?? {}) && (x.req as { milestone: string }).milestone === m.id);
    ml.append(h('li', got ? 'on' : '', got ? svg(CHECK, 'tick') : svg(LOCK, 'lock'),
      h('span', '', h('b', '', m.name), h('small', '', m.desc + (gives.length ? ` · unlocks ${gives.map((x) => x.name).join(', ')}` : ''))),
      h('em', '', `+${m.cr} CR`)));
  }
}

// ============================================================= leaderboard
const SIGN_NOTE = 'No account. Only the name and your best scores are sent, and new bests post after each shift.';
let bdShift = 0, bdReq = 0;
function tabBtn(shift: number, label: string) {
  const b = h('button', shift ? '' : 'all', label);
  b.dataset.shift = String(shift);
  b.setAttribute('role', 'tab');
  b.setAttribute('aria-label', shift ? `Shift ${shift}` : 'Career: every shift added up');
  b.onclick = () => { H.audio.ui(); showBoard(shift); };
  return b;
}

/** Open the board on a shift (0 is the career board). */
export function openBoard(shift = 0) {
  sheet('board');
  showSign(false);
  showBoard(shift);
}

function showSign(rename: boolean) {
  const b = H.save.board, form = $('bdSign'), input = $<HTMLInputElement>('bdName');
  const signed = !!(b.name && b.tag);
  form.hidden = signed && !rename;
  $('bdWho').hidden = !signed || rename;
  $('bdWho').replaceChildren(h('b', '', b.name), svg('<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>', ''));
  $('bdWho').setAttribute('aria-label', `Posting as ${b.name}. Change name`);
  $('bdGo').textContent = signed ? 'SAVE' : 'POST';
  $('bdNote').textContent = SIGN_NOTE;
  $('bdNote').classList.remove('bad');
  input.value = rename ? b.name : '';
  if (rename) input.focus();
}

async function signBoard() {
  const input = $<HTMLInputElement>('bdName'), note = $('bdNote'), go = $<HTMLButtonElement>('bdGo');
  const name = input.value.toUpperCase().replace(/[^A-Z0-9 .\-]/g, '').replace(/\s+/g, ' ').trim();
  const bad = (msg: string) => { note.textContent = msg; note.classList.add('bad'); H.audio.knock(); };
  if (name.length < 2 || name.length > 12) return bad('2 to 12 letters, numbers, spaces, dots or dashes.');
  go.disabled = true;
  try {
    await syncBoard(H.save, persist, name);
    H.audio.credit();
    input.blur();
    showSign(false);
    showBoard(bdShift);
  } catch (e) {
    bad(e instanceof BoardError && e.kind === 'name' ? 'That name can’t go on the board. Try another.' : 'Couldn’t reach the board. Check the connection and try again.');
  } finally { go.disabled = false; }
}

const shiftName = (n: number) => (n ? `SHIFT ${n}` : 'CAREER');
function bdState(text: string, retry = false) {
  const li = h('li', 'state', text);
  if (retry) { const b = h('button', '', 'TRY AGAIN'); b.onclick = () => { H.audio.ui(); showBoard(bdShift); }; li.append(b); }
  $('bdList').replaceChildren(li);
}

async function showBoard(shift: number) {
  bdShift = shift;
  for (const b of $('bdTabs').querySelectorAll<HTMLButtonElement>('button')) {
    const on = b.dataset.shift === String(shift);
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-selected', String(on));
    if (on) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  const d = H.save, head = $('bdHead');
  head.replaceChildren(h('span', '', shift ? `SHIFT ${shift} · BEST SCORE` : 'EVERY SHIFT’S BEST, ADDED UP'));
  bdState('READING THE BOARD…');
  const req = ++bdReq;
  let b: Board;
  try {
    // anything new goes up first, so your row is current
    await syncBoard(d, persist).catch(() => false);
    b = await readBoard(shift, d.board.tag);
  } catch {
    if (req === bdReq) bdState('THE BOARD IS OFFLINE', true);
    return;
  }
  if (req !== bdReq || $('board').hidden) return;
  head.append(h('span', '', b.total ? `${fmt(b.total)} ON THE BOARD` : ''));
  const list = $('bdList'), me = d.board.tag;
  const line = (r: { rank: number; name: string; score: number; tier: number; tag?: string }, cls = '') =>
    h('li', [cls, r.rank <= 3 ? `r${r.rank}` : ''].filter(Boolean).join(' '),
      h('span', 'rk', r.rank ? String(r.rank) : '–'), h('span', 'nm', r.name), h('b', 'sc', fmt(r.score)),
      shift ? stars(Math.min(3, r.tier), 'stars sm') : h('span', 'x', `${r.tier}/${SHIFTS.length}`));
  list.replaceChildren(...b.rows.map((r) => line(r, r.tag === me ? 'me' : '')));
  if (b.you && !b.rows.some((r) => r.tag === me)) list.append(h('li', 'gap', '···'), line(b.you, 'me'));
  // not on the board yet: show where your own best would sit
  if (!me) {
    const mine = shift ? d.rec[shift]?.score ?? 0 : careerScore(d);
    if (mine > 0) {
      const tier = shift ? d.rec[shift]?.tier ?? 0 : unsent(d).length;
      const rank = b.rows.filter((r) => r.score > mine).length + 1;
      const ghost = line({ rank: rank > b.rows.length && b.total > b.rows.length ? 0 : rank, name: 'YOU', score: mine, tier }, 'ghost');
      const at = rank - 1 < b.rows.length ? list.children[rank - 1] : null;
      list.insertBefore(ghost, at);
    }
  }
  if (!list.childElementCount) bdState(`NOBODY ON THE ${shiftName(shift)} BOARD YET`);
}

/** After a shift: post it, then show where it landed on the card. */
let rankShift = 0, rankReq = 0;
export async function boardAfterShift(shiftId: number, scored: boolean) {
  const chip = $('scoreRank'), d = H.save, req = ++rankReq;
  rankShift = shiftId;
  chip.hidden = true;
  if (!scored || !d.rec[shiftId]?.score) return;
  if (!d.board.tag) {
    chip.replaceChildren('POST TO LEADERBOARD ›');
    chip.hidden = false;
    return;
  }
  try {
    await syncBoard(d, persist);
    const b = await readBoard(shiftId, d.board.tag);
    if (!b.you || req !== rankReq) return;
    chip.replaceChildren('BOARD ', h('b', '', `#${b.you.rank}`), ` OF ${fmt(b.total)} ›`);
    chip.hidden = false;
  } catch { /* offline: the next shift or a look at the board posts it */ }
}

// ============================================================== score card
const cardTimers: number[] = [];
export function clearCard() { while (cardTimers.length) clearTimeout(cardTimers.pop()); }

/** Fill the end-of-shift card and run its reveal: score counts up, then the pay lands. */
export function fillCard(o: Outcome | null, r: Report, shiftIdx: number) {
  clearCard();
  const s = SHIFTS[shiftIdx], card = $('card');
  card.classList.toggle('tripped', r.tripped);
  $('cardShift').textContent = `SHIFT ${s.id}. ${s.log}`;
  const ge = $('cardGrade');
  const g = o?.score.grade ?? 0;
  ge.textContent = r.tripped ? 'TRIPPED THE BREAKER' : GRADES[g];
  ge.className = 'g' + g;

  // score block
  const num = $('scoreNum'), sc = o?.score;
  num.textContent = '0';
  $('scoreStars').replaceChildren(stars(o ? Math.min(3, o.tier) : 0));
  $('scoreStars').classList.toggle('perfect', o?.tier === 4);
  const pb = $('scorePb');
  pb.className = '';
  pb.textContent = r.tripped ? 'NO SCORE' : o?.record ? (o.prevBest ? `NEW RECORD · WAS ${fmt(o.prevBest)}` : 'FIRST RECORD') : `RECORD ${fmt(H.save.rec[s.id]?.score ?? 0)}`;
  if (o?.record) pb.className = 'rec';
  $('scoreTier').textContent = o && o.tier ? TIERS[o.tier] : '';
  $('scoreTier').className = o ? `t${o.tier}` : '';

  const zl = $('cardZones');
  zl.innerHTML = '';
  zl.hidden = r.tripped;
  if (!r.tripped)
    for (let z = 1; z <= 6; z++) {
      const v = Math.floor(r.zones[z] + 0.05);
      zl.append(h('li', v >= 100 ? 'full' : v < 90 ? 'miss' : '', ZONE_NAMES[z].replace(' OF HOUSING', ''), h('b', '', v + '%')));
    }

  const parts = $('cardParts');
  parts.innerHTML = '';
  parts.hidden = r.tripped || !sc;
  if (sc && !r.tripped) {
    for (const p of PARTS) {
      const bar = h('i', '', h('span', ''));
      bar.firstElementChild!.setAttribute('style', `--w:${(sc.parts[p] / MAX[p]) * 100}%`);
      parts.append(h('li', p, h('span', 'pn', PART_NAMES[p]), bar, h('b', '', `${sc.parts[p]}`, h('small', '', `/${MAX[p]}`))));
    }
    for (const b of sc.bonuses) parts.append(h('li', 'bonus', h('span', 'pn', b.name), h('i', 'none'), h('b', '', `+${b.pts}`)));
    if (o?.challenge) {
      const c = o.challenge;
      parts.append(h('li', 'chal' + (c.passed ? ' ok' : ' miss'), h('span', 'pn', c.c.name), h('i', 'none'), h('b', '', c.passed ? `×${c.c.mult.toFixed(2)}` : 'MISSED')));
    }
    if (sc.gate < 0.99) parts.append(h('li', 'gate', h('span', 'pn', `Water, time and safety count ${Math.round(sc.gate * 100)}%: clean it first.`)));
  }

  const over = r.minutes - 20;
  $('cardStats').textContent = `WATER ${r.gallons.toFixed(1)} GAL (PAR ${s.parGal.toFixed(1)})   CLOCK ${clockText(r.minutes)}`;
  const note = $('cardNote');
  note.textContent = r.tripped ? 'Water in the motor housing. Shift over.' : over > 0.5 ? `Store closed at 9:00. Out at ${clockText(r.minutes)}. Manager noted it.` : over < -3 ? `Done ${Math.floor(-over)} min before close.` : '';
  note.style.color = over > 0.5 || r.tripped ? '' : 'var(--dim)';

  // pay and unlocks
  const pay = $('cardPay');
  pay.innerHTML = '';
  pay.hidden = true;
  if (o && (o.credits.length || o.medals.length || o.items.length)) {
    const lines = h('ul', 'lines');
    for (const l of o.credits) lines.append(h('li', '', h('span', '', l.label), h('b', '', `+${l.cr}`)));
    const news = h('div', 'news');
    for (const id of o.medals) news.append(h('span', 'new medalNew', medalBadge(id, true), MEDALS.find((m) => m.id === id)!.name));
    for (const m of o.milestones) news.append(h('span', 'new', svg(CHECK, 'tick'), m.name));
    for (const c of o.items) news.append(h('span', 'new item', swatch(c), `UNLOCKED: ${c.name}`));
    pay.append(h('div', 'payHead', h('small', '', 'SHOP CREDITS'), h('b', '', o.creditTotal ? `+${fmt(o.creditTotal)}` : '0'), h('span', 'bal', 'BALANCE ', h('span', 'crNum', fmt(H.save.credits)))), lines);
    if (news.childElementCount) pay.append(news);
  }

  const next = card.querySelector('[data-act=next]') as HTMLButtonElement;
  next.hidden = shiftIdx >= SHIFTS.length - 1;
  next.disabled = !unlocked(H.save, shiftIdx + 1);
  next.classList.toggle('primary', !next.disabled);
  (card.querySelector('.cardScroll') as HTMLElement).scrollTop = 0;
  card.hidden = false;

  // reveal
  if (!sc || r.tripped) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const total = sc.total, dur = reduce ? 0 : 900, t0 = performance.now() + 380;
  let lastTick = 0;
  const step = () => {
    const u = Math.min(1, Math.max(0, (performance.now() - t0) / Math.max(1, dur)));
    const e = 1 - Math.pow(1 - u, 3);
    num.textContent = fmt(total * e);
    if (u > 0 && u < 1 && performance.now() - lastTick > 55) { H.audio.count(); lastTick = performance.now(); }
    if (u < 1) cardTimers.push(window.setTimeout(step, 16));
    else {
      num.classList.remove('land'); void num.offsetWidth; num.classList.add('land');
      if (!pay.childElementCount) return;
      cardTimers.push(window.setTimeout(() => { pay.hidden = false; H.audio.credit(); pay.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' }); if (o?.items.length || o?.milestones.length || o?.medals.length) cardTimers.push(window.setTimeout(() => H.audio.unlock(), 260)); }, 220));
    }
  };
  cardTimers.push(window.setTimeout(step, 380));
}
