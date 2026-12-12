import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CHALLENGES, COSMETICS, MILESTONES, RECORD_DIV, SETS, UPGRADES, buyCosmetic, buySet, buyUpgrade, challengeOpen, checkMilestones, cosState,
  equip, equipSet, fitUpgrade, loadout, lookOf, nextLevel, settle,
} from '../src/progress';
import { BACK_PAY, currentShift, freshSave, loadSave, storeSave } from '../src/save';
import { MAX, MEDALS, PARTS, cleanIndex, scoreShift, starsFor, targets, tierFor } from '../src/score';
import { Report, SHIFTS, gradeOf } from '../src/shifts';
import { JET, FLAT, SHOWER, STOCK, Sim, SprayInput } from '../src/sim';
import { FC, FW, MOTOR, OUTLET, POCKETS } from '../src/geom';

afterEach(() => vi.unstubAllGlobals());

const rep = (v: number, o: Partial<Report> = {}): Report => ({ zones: [0, v, v, v, v, v, o.zones?.[6] ?? v], gallons: 5, minutes: 14, tripped: false, peakMoisture: 0, clogs: 0, ...o, ...(o.zones ? { zones: o.zones } : {}) });
const S1 = SHIFTS[0];

/** In-memory localStorage. */
function memStore() {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) });
  return m;
}

describe('shift score', () => {
  it('adds up to 1,000 for a perfect run before bonuses, with quality the largest part', () => {
    expect(PARTS.reduce((a, p) => a + MAX[p], 0)).toBe(1000);
    expect(Math.max(...PARTS.map((p) => MAX[p]))).toBe(MAX.quality);
    const sc = scoreShift(rep(100, { gallons: 4, minutes: 9 }), S1);
    expect(sc.base).toBe(1000);
    expect(sc.grade).toBe(4);
    expect(sc.bonuses.map((b) => b.id)).toEqual(['perfect', 'sweep']);
    expect(sc.total).toBe(1150);
  });

  it('speed and dry hands never make up for a dirty machine', () => {
    // walking away at once: no water, no time, no risk
    const quit = scoreShift(rep(55, { gallons: 0, minutes: 0.2 }), S1);
    expect(quit.base).toBeLessThan(60);
    // a sloppy fast job against a slow, wet, thorough one
    const fast = scoreShift(rep(88, { gallons: 2, minutes: 5 }), S1);
    const slow = scoreShift(rep(99, { gallons: S1.parGal * 1.8, minutes: 25, peakMoisture: 0.6 }), S1);
    expect(slow.total).toBeGreaterThan(fast.total);
    // efficiency only reaches full weight on a properly cleaned machine
    expect(fast.gate).toBeLessThan(0.3);
    expect(slow.gate).toBe(1);
  });

  it('every efficiency point is gated by cleanliness, so cleaning always pays more than saving', () => {
    for (let v = 70; v < 99; v += 3) {
      const lean = scoreShift(rep(v, { gallons: 0.5, minutes: 3 }), S1);
      const cleaner = scoreShift(rep(v + 3, { gallons: S1.parGal * 2, minutes: 26 }), S1);
      expect(cleaner.parts.quality - lean.parts.quality).toBeGreaterThan(0);
      expect(cleaner.total).toBeGreaterThanOrEqual(lean.total - 120);
    }
  });

  it('a tripped breaker scores nothing', () => {
    expect(scoreShift(rep(100, { tripped: true }), S1).total).toBe(0);
  });

  it('safe operation drops with motor moisture and drain clogs', () => {
    const a = scoreShift(rep(99), S1).parts.safety;
    const b = scoreShift(rep(99, { peakMoisture: 0.7 }), S1).parts.safety;
    const c = scoreShift(rep(99, { clogs: 2 }), S1).parts.safety;
    expect(a).toBe(100);
    expect(b).toBeLessThan(a);
    expect(c).toBe(60);
  });

  it('stars need a passing grade and climb bronze, silver, gold; perfect needs a PERFECT grade', () => {
    const t = targets(S1);
    expect(t[0]).toBeLessThan(t[1]);
    expect(t[1]).toBeLessThan(t[2]);
    expect(starsFor(scoreShift(rep(90), S1), S1)).toBe(0); // PASSABLE earns no stars
    const shop = scoreShift(rep(98.5, { gallons: 6, minutes: 15 }), S1);
    expect(shop.grade).toBe(3);
    expect(starsFor(shop, S1)).toBeGreaterThanOrEqual(2);
    const perfect = scoreShift(rep(100, { gallons: 5, minutes: 12 }), S1);
    expect(tierFor(perfect, S1)).toBe(4);
    // harder shifts ask a little less
    expect(targets(SHIFTS[7])[2]).toBeLessThan(t[2]);
  });

  it('challenge multipliers apply only to a passing machine and do not move the stars', () => {
    const r = rep(97.5);
    const plain = scoreShift(r, S1), boosted = scoreShift(r, S1, 1.25);
    expect(boosted.total).toBe(Math.round(plain.shift * 1.25));
    expect(starsFor(boosted, S1)).toBe(starsFor(plain, S1));
    expect(scoreShift(rep(80), S1, 1.25).mult).toBe(1);
  });

  it('cleanIndex leans on the worst zone', () => {
    expect(cleanIndex({ ...rep(100), zones: [0, 100, 100, 100, 100, 50, 0] })).toBeLessThan(85);
  });
});

describe('medals', () => {
  const s = S1;
  const has = (r: Report) => MEDALS.filter((m) => m.test(r, scoreShift(r, s), s)).map((m) => m.id);
  it('reward water, time, coverage and quality, never at the expense of the clean', () => {
    expect(has(rep(98.6, { gallons: s.parGal * 0.7, minutes: 18, zones: [0, 98.6, 98.6, 98.6, 98.6, 98.6, 20] }))).toEqual(['water']);
    expect(has(rep(99.5, { gallons: 6, minutes: 13, zones: [0, 99.5, 99.5, 99.5, 99.5, 99.5, 99] }))).toEqual(['clock', 'corners', 'shopclean']);
    // fast but only CLEAN: no Clock Puncher
    expect(has(rep(95, { minutes: 8 }))).not.toContain('clock');
  });
});

describe('Shop Credits', () => {
  it('pay for a first clear, stars and medals, then only the shift wage for a repeat', () => {
    const d = freshSave();
    const r = rep(98.6, { gallons: 6, minutes: 15 });
    const a = settle(d, 0, r);
    expect(a.firstClear).toBe(true);
    expect(a.record).toBe(true);
    expect(a.credits.map((l) => l.label)).toEqual(expect.arrayContaining(['SHIFT PAY', 'FIRST SCORE', 'FIRST SHIFT']));
    const after = d.credits;
    expect(after).toBe(a.creditTotal);
    const b = settle(d, 0, r);
    expect(b.record).toBe(false);
    expect(b.credits).toEqual([{ label: 'SHIFT PAY', cr: 10 + 5 * Math.min(3, b.tier) }]);
    expect(d.earned).toBe(after + b.creditTotal);
  });

  it('keep a first clear rewarding but well short of buying out the shop', () => {
    // a strong gold first clear of shift 1 (SHOP-CLEAN, two medals, first-shift milestone)
    const d = freshSave();
    const o = settle(d, 0, rep(99.5, { gallons: 5.2, minutes: 14, zones: [0, 99.5, 99.5, 99.5, 99.5, 99.5, 3] }));
    expect(o.tier).toBe(3);
    expect(o.creditTotal).toBeGreaterThan(200);
    expect(o.creditTotal).toBeLessThan(300);
  });

  it('pay only the improvement on a new record', () => {
    const d = freshSave();
    const a = settle(d, 0, rep(96, { gallons: 6, minutes: 15 }));
    const b = settle(d, 0, rep(99, { gallons: 5, minutes: 12 }));
    const line = b.credits.find((l) => l.label === 'NEW RECORD')!;
    expect(line.cr).toBe(Math.ceil((b.score.total - a.score.total) / RECORD_DIV));
    expect(d.rec[1].score).toBe(b.score.total);
  });

  it('pay nothing for a failed or tripped shift', () => {
    const d = freshSave();
    expect(settle(d, 0, rep(70)).creditTotal).toBe(0);
    expect(settle(d, 0, rep(100, { tripped: true })).creditTotal).toBe(0);
    expect(d.credits).toBe(0);
    expect(d.best[1]?.g ?? 0).toBe(0);
  });
});

describe('campaign', () => {
  it('passing at CLEAN still opens the next shift and the streak counts strong shifts in a row', () => {
    const d = freshSave();
    settle(d, 0, rep(95, { gallons: 7, minutes: 18 }));
    expect(currentShift(d)).toBe(1);
    const strong = rep(99, { gallons: 5, minutes: 13 });
    for (let i = 0; i < 5; i++) settle(d, 0, strong);
    expect(d.career.bestStreak).toBeGreaterThanOrEqual(5);
    expect(d.career.milestones).toContain('streak');
    settle(d, 0, rep(60));
    expect(d.career.streak).toBe(0);
  });

  it('challenges open by campaign progress on passed shifts, and pay once', () => {
    const d = freshSave();
    const ration = CHALLENGES.find((c) => c.id === 'ration')!;
    expect(challengeOpen(d, ration, 1)).toBe(false);
    settle(d, 0, rep(95)); settle(d, 1, rep(95));
    expect(challengeOpen(d, ration, 1)).toBe(true);
    expect(challengeOpen(d, ration, 3)).toBe(false); // shift 3 not passed yet
    const o = settle(d, 0, rep(98, { gallons: 4 }), 'ration');
    expect(o.challenge?.passed).toBe(true);
    expect(o.score.mult).toBe(1.25);
    expect(o.credits.some((l) => l.label === 'RATIONED')).toBe(true);
    expect(settle(d, 0, rep(98, { gallons: 4 }), 'ration').credits.some((l) => l.label === 'RATIONED')).toBe(false);
    const miss = settle(d, 0, rep(80), 'ration');
    expect(miss.challenge?.passed).toBe(false);
    expect(miss.score.mult).toBe(1);
  });

  it('every milestone and prestige item is reachable from a full season', () => {
    const d = freshSave();
    for (let i = 0; i < SHIFTS.length; i++) {
      settle(d, i, rep(100, { gallons: 1, minutes: 9 }));
      for (const c of CHALLENGES) settle(d, i, rep(100, { gallons: 1, minutes: 9 }), c.id);
    }
    expect(d.career.milestones.sort()).toEqual(MILESTONES.map((m) => m.id).sort());
    for (const c of COSMETICS.filter((x) => x.prestige)) expect(cosState(d, c)).toBe('owned');
  });
});

describe('upgrades', () => {
  it('cost credits, open by campaign progress and can be fitted down to stock', () => {
    const d = freshSave();
    expect(buyUpgrade(d, 'head')).toBe(false); // broke
    d.credits = 5000;
    expect(buyUpgrade(d, 'head')).toBe(true);
    expect(d.credits).toBe(5000 - UPGRADES[0].costs[0]);
    expect(nextLevel(d, 'head')!.open).toBe(false); // level 2 waits for shift 3
    expect(buyUpgrade(d, 'head')).toBe(false);
    for (let i = 0; i < 3; i++) settle(d, i, rep(95));
    expect(buyUpgrade(d, 'head')).toBe(true);
    expect(fitUpgrade(d, 'head', 0)).toBe(true);
    expect(loadout(d).sim).toEqual(STOCK);
    expect(fitUpgrade(d, 'head', 3)).toBe(false);
  });

  it('every line has a measurable effect at every level, and no level is free', () => {
    for (const u of UPGRADES) {
      const d = freshSave();
      const base = JSON.stringify(loadout(d));
      for (let l = 1; l < u.levels.length; l++) {
        d.up[u.id] = { own: l, fit: l };
        expect(JSON.stringify(loadout(d))).not.toBe(base);
        expect(u.costs[l - 1]).toBeGreaterThan(0);
        expect(u.effects(l).length).toBeGreaterThan(0);
      }
    }
  });

  const off: SprayInput = { on: false, tx: 0, ty: 0, nx: 0, ny: 0, hn: 300, pattern: 0 };
  const run = (s: Sim, sec: number, sp: SprayInput) => { for (let t = 0; t < sec; t += 1 / 60) s.step(1 / 60, sp); };
  const pasteAt = (s: Sim, x: number, y: number) => s.paste[((y / FC) | 0) * FW + ((x / FC) | 0)];
  const kitAt = (id: 'head' | 'flow' | 'doser' | 'drain', lv: number) => { const d = freshSave(); d.up[id] = { own: lv, fit: lv }; return loadout(d).sim; };

  it('stock kit leaves the simulation exactly as it was', () => {
    const a = new Sim(SHIFTS[2]), b = new Sim(SHIFTS[2], loadout(freshSave()).sim);
    const sp: SprayInput = { on: true, tx: 400, ty: 600, nx: 470, ny: 690, hn: 170, pattern: FLAT };
    run(a, 1, sp); run(b, 1, sp);
    expect(b.gallons).toBe(a.gallons);
    expect(Array.from(b.paste.slice(0, 4000))).toEqual(Array.from(a.paste.slice(0, 4000)));
  });

  it('the flow restrictor uses less water for the same spray', () => {
    const a = new Sim(SHIFTS[0]), b = new Sim(SHIFTS[0], kitAt('flow', 3));
    const sp: SprayInput = { on: true, tx: 400, ty: 600, nx: 470, ny: 690, hn: 170, pattern: FLAT };
    run(a, 2, sp); run(b, 2, sp);
    expect(b.gallons).toBeCloseTo(a.gallons * 0.7, 5);
  });

  it('the pressure head and degreaser strip more paste in the same time', () => {
    const sp: SprayInput = { on: true, tx: POCKETS[0].x, ty: POCKETS[0].y, nx: 230, ny: 800, hn: 300, pattern: JET };
    const stock = new Sim(SHIFTS[2]), head = new Sim(SHIFTS[2], kitAt('head', 3)), dose = new Sim(SHIFTS[2], kitAt('doser', 3));
    run(stock, 0.5, sp); run(head, 0.5, sp); run(dose, 0.5, sp);
    const p = (s: Sim) => pasteAt(s, POCKETS[0].x, POCKETS[0].y) + pasteAt(s, POCKETS[0].x + 4, POCKETS[0].y + 4) + pasteAt(s, POCKETS[0].x - 4, POCKETS[0].y - 4);
    expect(p(head)).toBeLessThan(p(stock));
    expect(p(dose)).toBeLessThan(p(stock));
  });

  it('a wider drain hose takes more grit before it clogs and flushes faster', () => {
    const load = (s: Sim) => { for (const d of s.debris.slice(0, 16)) { d.stuck = false; d.x = OUTLET.x + 4; d.y = OUTLET.y - 4; } run(s, 0.2, off); return s.clogged; };
    const SH = SHIFTS[6];
    expect(load(new Sim(SH))).toBe(true);
    expect(load(new Sim(SH, kitAt('drain', 3)))).toBe(false);
    const k = kitAt('drain', 3);
    expect(k.flush).toBeLessThan(STOCK.flush);
    const s = new Sim(SH, k);
    s.clogged = true;
    run(s, 0.9, { on: true, tx: OUTLET.x, ty: OUTLET.y, nx: OUTLET.x + 60, ny: OUTLET.y + 200, hn: 300, pattern: SHOWER });
    expect(s.clogged).toBe(false);
  });

  it('the sim records the peak motor moisture and every clog for the safety score', () => {
    const s = new Sim(SHIFTS[0]);
    run(s, 0.8, { on: true, tx: (MOTOR.x0 + MOTOR.x1) / 2, ty: (MOTOR.y0 + MOTOR.y1) / 2, nx: 420, ny: 620, hn: 300, pattern: SHOWER });
    expect(s.peakMoisture).toBeGreaterThan(0.05);
    run(s, 5, off);
    expect(s.peakMoisture).toBeGreaterThan(s.moisture);
  });
});

describe('sprayer cosmetics', () => {
  it('stock parts are owned, purchases cost credits, locked parts wait for their requirement', () => {
    const d = freshSave();
    expect(cosState(d, COSMETICS.find((c) => c.id === 'body-stock')!)).toBe('owned');
    expect(buyCosmetic(d, 'body-matte')).toBe(false);
    d.credits = 1000;
    expect(buyCosmetic(d, 'body-matte')).toBe(true);
    expect(d.credits).toBe(940);
    expect(buyCosmetic(d, 'body-matte')).toBe(false); // already owned
    expect(buyCosmetic(d, 'body-alu')).toBe(false); // waits for shift 3
    expect(buyCosmetic(d, 'body-chrome')).toBe(false); // prestige: earned, not sold
    expect(equip(d, 'body-alu')).toBe(false);
    expect(equip(d, 'body-matte')).toBe(true);
    expect(lookOf(d.eq).body.id).toBe('body-matte');
  });

  it('sets sell their missing parts at a quarter off and equip in one go', () => {
    const d = freshSave();
    d.credits = 1000;
    const set = SETS.find((s) => s.id === 'set-rental')!;
    const full = Object.values(set.items).map((id) => COSMETICS.find((c) => c.id === id)!.cost).reduce((a, b) => a + b, 0);
    expect(buySet(d, 'set-rental')).toBe(true);
    expect(d.credits).toBe(1000 - Math.round(full * 0.75));
    expect(equipSet(d, 'set-rental')).toBe(true);
    expect(d.eq).toMatchObject(set.items);
    expect(buySet(d, 'set-spotless')).toBe(false);
  });

  it('a set that names only some parts leaves the rest as they were', () => {
    const d = freshSave();
    d.credits = 9999;
    buyCosmetic(d, 'hat-cowboy'); equip(d, 'hat-cowboy');
    expect(buySet(d, 'set-hotrod')).toBe(true);
    expect(equipSet(d, 'set-hotrod')).toBe(true);
    expect(d.eq).toMatchObject({ decal: 'decal-flames', face: 'face-aviators', charm: 'charm-dice', hat: 'hat-cowboy', grip: 'grip-stock' });
  });

  it('every hat, face and charm can be taken off, and every new part has a line to sell it', () => {
    for (const slot of ['hat', 'face', 'charm'] as const) {
      const none = COSMETICS.find((c) => c.slot === slot && c.cost === 0 && !c.prestige);
      expect(none?.style).toBe('none');
      for (const c of COSMETICS.filter((x) => x.slot === slot && x.style !== 'none')) expect(c.quip, c.id).toBeTruthy();
    }
    expect(new Set(COSMETICS.map((c) => c.id)).size).toBe(COSMETICS.length);
  });

  it('are visual only: the look never changes the equipment loadout', () => {
    const d = freshSave();
    const before = JSON.stringify(loadout(d));
    d.credits = 9999; buySet(d, 'set-rental'); equipSet(d, 'set-rental');
    expect(JSON.stringify(loadout(d))).toBe(before);
  });
});

describe('save persistence', () => {
  it('round-trips records, credits, upgrades and the equipped look', () => {
    memStore();
    const d = freshSave();
    settle(d, 0, rep(99, { gallons: 5, minutes: 13 }));
    d.credits += 500; d.earned += 500;
    buyUpgrade(d, 'flow'); buyCosmetic(d, 'hose-red'); equip(d, 'hose-red');
    storeSave(d);
    const e = loadSave();
    expect(e.rec[1]).toEqual(d.rec[1]);
    expect(e.credits).toBe(d.credits);
    expect(e.earned).toBe(d.earned);
    expect(e.up.flow).toEqual({ own: 1, fit: 1 });
    expect(e.eq.hose).toBe('hose-red');
    expect(e.career).toEqual(d.career);
    expect(e.best).toEqual(d.best);
  });

  it('pays back credits once for grades from before Shop Credits, and rejects junk', () => {
    const m = memStore();
    m.set('swarf.v1', JSON.stringify({ best: { 1: { g: 3, gal: 5, min: 12 }, 2: { g: 2, gal: 7, min: 16 }, 3: { g: 1, gal: 7, min: 16 } }, muted: false, seenHelp: true }));
    const d = loadSave();
    expect(d.credits).toBe(BACK_PAY(3) + BACK_PAY(2));
    expect(checkMilestones(d).got.map((x) => x.id)).toEqual(['first']);
    storeSave(d);
    expect(loadSave().credits).toBe(d.credits); // not paid twice
    m.set('swarf.v1', JSON.stringify({ credits: -5, earned: 'x', up: { head: { own: 9, fit: 7 }, nope: { own: 1 } }, owned: ['body-matte', 'body-chrome', 'bogus', 1], eq: { body: 'bogus', hose: 'hose-red', decal: 'body-matte' }, rec: { 1: { score: 'a', medals: ['water', 'fake'], tier: 9 } } }));
    const j = loadSave();
    expect(j.credits).toBe(0);
    expect(j.up.head).toEqual({ own: 3, fit: 3 });
    expect((j.up as Record<string, unknown>).nope).toBeUndefined();
    expect(j.owned).toEqual(['body-matte', 'body-chrome']);
    expect(j.eq.body).toBe('body-stock');
    expect(j.eq.hose).toBe('hose-stock'); // not owned
    expect(j.eq.decal).toBe('decal-none'); // wrong slot
    expect(j.rec[1]).toMatchObject({ score: 0, tier: 4, medals: ['water'] });
  });
});

describe('authenticity', () => {
  it('no shift loads wax or P-tex: debris is abrasive grit and steel burr curls', () => {
    for (const s of SHIFTS) {
      expect(s.log.toLowerCase()).not.toMatch(/wax|p-?tex/);
      expect(Object.keys(s)).not.toContain('wax');
      expect(Object.keys(s)).not.toContain('ptex');
    }
  });
  it('grading is untouched by the score layer', () => {
    const r = rep(95, { gallons: 9, minutes: 19 });
    expect(scoreShift(r, S1).grade).toBe(gradeOf(r, S1));
  });
});
