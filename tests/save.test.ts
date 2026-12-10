import { afterEach, describe, expect, it, vi } from 'vitest';
import { SaveData, currentShift, loadSave, recordBest, storeSave, unlocked } from '../src/save';
import { OUTLET, CARR, FC, FW, Zone } from '../src/geom';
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
    const d: SaveData = { best: {}, muted: false, seenHelp: false };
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
  it('sludge under the carriage only moves when the jet runs along its front lip', () => {
    const s = new Sim(SHIFTS[0]);
    const v0 = under(s);
    for (let t = 0; t < 3; t += 1 / 60) s.step(1 / 60, { on: true, tx: 606, ty: 640, nx: 640, ny: 760, hn: 170, pattern: JET });
    expect(under(s)).toBeGreaterThan(v0 * 0.9);
    for (let t = 0; t < 4; t += 1 / 60) s.step(1 / 60, { on: true, tx: 545 + (t / 4) * 125, ty: 721, nx: 640, ny: 880, hn: 200, pattern: JET });
    expect(under(s)).toBeLessThan(v0 * 0.5);
  });

  it('a quarter-turn jog brings the disc out from under the guard', () => {
    const s = new Sim(SHIFTS[0]);
    const hidden0 = s.zonePct[Zone.Hidden];
    const blast = () => { for (let t = 0; t < 4; t += 1 / 60) { const a = -1.4 + (t / 4) * 1.3; s.step(1 / 60, { on: true, tx: 520 + Math.cos(a) * 124, ty: 366 + Math.sin(a) * 124, nx: 560 + Math.cos(a) * 124, ny: 440 + Math.sin(a) * 124, hn: 170, pattern: FLAT }); } };
    blast();
    s.computeStats();
    expect(s.zonePct[Zone.Hidden]).toBeLessThan(hidden0 + 1);
    expect(s.jog(1)).toBe(true);
    for (let t = 0; t < 1; t += 1 / 60) s.step(1 / 60, { on: false, tx: 0, ty: 0, nx: 0, ny: 0, hn: 300, pattern: 0 });
    // what was under the guard now sits a quarter turn on
    for (let t = 0; t < 4; t += 1 / 60) { const a = 0.2 + (t / 4) * 1.3; s.step(1 / 60, { on: true, tx: 520 + Math.cos(a) * 124, ty: 366 + Math.sin(a) * 124, nx: 560 + Math.cos(a) * 124, ny: 440 + Math.sin(a) * 124, hn: 170, pattern: FLAT }); }
    s.computeStats();
    expect(s.zonePct[Zone.Hidden]).toBeGreaterThan(hidden0 + 3);
  });
});
void OUTLET;
