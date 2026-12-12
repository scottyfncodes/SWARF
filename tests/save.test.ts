import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentShift, freshSave, loadSave, recordBest, storeSave, unlocked } from '../src/save';
import { OUTLET, CARR, BELT, DISC, FC, FW, Zone } from '../src/geom';
import { FLAT, JET, Sim } from '../src/sim';
import { SHIFTS } from '../src/shifts';

afterEach(() => vi.unstubAllGlobals());

describe('save', () => {
  it('survives storage that throws or holds junk', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } });
    const d = loadSave();
    expect(d.best).toEqual({});
    expect(() => storeSave(d)).not.toThrow();
    vi.stubGlobal('localStorage', { getItem: () => '{"best":{"1":{"g":"x"},"2":{"g":9,"gal":3,"min":4}},"muted":1}', setItem: () => {} });
    const j = loadSave();
    expect(j.best[1]).toBeUndefined();
    expect(j.best[2].g).toBe(4);
    expect(j.muted).toBe(true);
  });

  it('keeps the best grade and unlocks the next shift at CLEAN', () => {
    const d = freshSave();
    recordBest(d, 1, { g: 1, gal: 5, min: 10 });
    expect(unlocked(d, 1)).toBe(false);
    recordBest(d, 1, { g: 2, gal: 7, min: 10 });
    recordBest(d, 1, { g: 1, gal: 2, min: 10 });
    expect(d.best[1]).toEqual({ g: 2, gal: 7, min: 10 });
    expect(unlocked(d, 1)).toBe(true);
    expect(currentShift(d)).toBe(1);
  });
});

describe('hidden spots', () => {
  const under = (s: Sim) => { let v = 0; for (let y = CARR.y0 + 10; y < CARR.y1 - 10; y += FC) for (let x = CARR.x0 + 10; x < CARR.x1 - 10; x += FC) v += s.paste[(y / FC) * FW + x / FC]; return v; };
  it('sludge under the clamp block only moves when the jet drives into its open right side', () => {
    const s = new Sim(SHIFTS[0]);
    const v0 = under(s);
    for (let t = 0; t < 3; t += 1 / 60) s.step(1 / 60, { on: true, tx: 180, ty: 740, nx: 200, ny: 860, hn: 170, pattern: JET });
    expect(under(s)).toBeGreaterThan(v0 * 0.9);
    // along the right lip, but aimed straight back: the jet glances off
    for (let t = 0; t < 2; t += 1 / 60) s.step(1 / 60, { on: true, tx: CARR.x1 + 2, ty: CARR.y0 + 10 + (t / 2) * 90, nx: CARR.x1 + 2, ny: 900, hn: 200, pattern: JET });
    expect(under(s)).toBeGreaterThan(v0 * 0.9);
    for (let t = 0; t < 4; t += 1 / 60) s.step(1 / 60, { on: true, tx: CARR.x1 + 2, ty: CARR.y0 + 4 + (t / 4) * 104, nx: 540, ny: 900, hn: 200, pattern: JET });
    expect(under(s)).toBeLessThan(v0 * 0.5);
  });

  it('a quarter-turn jog brings the tyre out from under the belt', () => {
    const s = new Sim(SHIFTS[0]);
    const hidden0 = s.zonePct[Zone.Hidden];
    const r = DISC.r - 4;
    const blast = (a0: number, a1: number) => { for (let t = 0; t < 4; t += 1 / 60) { const a = a0 + (t / 4) * (a1 - a0); s.step(1 / 60, { on: true, tx: DISC.x + Math.cos(a) * r, ty: DISC.y + Math.sin(a) * r, nx: DISC.x + Math.cos(a) * r + 40, ny: DISC.y + Math.sin(a) * r + 74, hn: 170, pattern: FLAT }); } };
    // hosing the belt itself reaches nothing underneath
    blast(BELT.a0 + 0.2, BELT.a1 - 0.2);
    s.computeStats();
    expect(s.zonePct[Zone.Hidden]).toBeLessThan(hidden0 + 1);
    expect(s.jog(1)).toBe(true);
    for (let t = 0; t < 1; t += 1 / 60) s.step(1 / 60, { on: false, tx: 0, ty: 0, nx: 0, ny: 0, hn: 300, pattern: 0 });
    // what was under the belt now sits a quarter turn on, in the open arc
    blast(BELT.a1 + 0.05, BELT.a1 + Math.PI / 2 - 0.05);
    s.computeStats();
    expect(s.zonePct[Zone.Hidden]).toBeGreaterThan(hidden0 + 3);
  });
});
void OUTLET;
