import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentShift, freshSave, loadSave, recordBest, storeSave, unlocked } from '../src/save';
import { OUTLET, CARR, DISC, DN, DZ, FC, FW, Zone } from '../src/geom';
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

  // disc-local cells: centre offsets from the wheel's own centre, before it turns
  const cells = (s: Sim, pick: (lx: number, ly: number, z: number) => boolean) => {
    let v = 0;
    for (let j = 0; j < DN; j++) for (let i = 0; i < DN; i++) { const k = j * DN + i; if (pick(i * 2 + 1 - DN, j * 2 + 1 - DN, s.L.dz[k])) v += s.dPaste[k]; }
    return v;
  };
  const idle = (s: Sim, sec: number) => { for (let t = 0; t < sec; t += 1 / 60) s.step(1 / 60, { on: false, tx: 0, ty: 0, nx: 0, ny: 0, hn: 300, pattern: 0 }); };

  it('with the belt off, the tyre is plain wheel: a fan along it cleans it and nothing there is hidden', () => {
    const s = new Sim(SHIFTS[0]);
    const tyre = () => cells(s, (lx, ly, z) => z === DZ.Rim && Math.atan2(ly, lx) > 0.3 && Math.atan2(ly, lx) < 1.3);
    let hiddenTyre = 0;
    for (let k = 0; k < DN * DN; k++) if (s.L.dhid[k] && s.L.dz[k] !== DZ.Hole) hiddenTyre++;
    expect(hiddenTyre).toBe(0);
    const t0 = tyre();
    expect(t0).toBeGreaterThan(5);
    const r = DISC.r - 6;
    for (let t = 0; t < 4; t += 1 / 60) {
      const a = 0.3 + (t / 4) * 1.0, x = DISC.x + Math.cos(a) * r, y = DISC.y + Math.sin(a) * r;
      s.step(1 / 60, { on: true, tx: x, ty: y, nx: x + 30, ny: y + 160, hn: 170, pattern: FLAT });
    }
    expect(tyre()).toBeLessThan(t0 * 0.6);
  });

  it('a quarter-turn jog brings a back hole round to the front, where the jet drops into it', () => {
    const s = new Sim(SHIFTS[0]);
    // hole 3 (always packed) starts at the back right; hole 0 sits front right
    const hole3 = () => cells(s, (lx, ly, z) => z === DZ.Hole && lx > 0 && ly < 0);
    const at = (q: number) => { const a = Math.PI / 4 + (q * Math.PI) / 2 + s.discAngle; return { x: DISC.x + Math.cos(a) * DISC.holeDist, y: DISC.y + Math.sin(a) * DISC.holeDist }; };
    const blast = (c: { x: number; y: number }) => {
      for (let t = 0; t < 3; t += 1 / 60) s.step(1 / 60, { on: true, tx: c.x + Math.cos(t * 9) * 8, ty: c.y + Math.sin(t * 9) * 8, nx: 560, ny: 900, hn: 200, pattern: JET });
    };
    const v0 = hole3();
    expect(v0).toBeGreaterThan(5);
    // from out front the jet comes in too flat to get down a hole at the back
    blast(at(3));
    expect(hole3()).toBeCloseTo(v0, 3);
    expect(s.jog(1)).toBe(true);
    idle(s, 1);
    const c = at(3);
    expect(c.y).toBeGreaterThan(DISC.y); // now on the near side
    blast(c);
    expect(hole3()).toBeLessThan(v0 * 0.5);
  });
});
void OUTLET;
