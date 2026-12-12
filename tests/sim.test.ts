import { describe, expect, it } from 'vitest';
import { BELT, CELL, DISC, FC, FW, GW, MOTOR, OUTLET, PULLEY, Zone, beltRun, inWrap } from '../src/geom';
import { FLAT, JET, MIST, SHOWER, Sim, SprayInput } from '../src/sim';
import { SHIFTS, gradeOf } from '../src/shifts';

const off: SprayInput = { on: false, tx: 0, ty: 0, nx: 0, ny: 0, hn: 300, pattern: 0 };
const spray = (tx: number, ty: number, pattern: number, near = false): SprayInput =>
  near ? { on: true, tx, ty, nx: tx + 70, ny: ty + 90, hn: 170, pattern } : { on: true, tx, ty, nx: tx + 150, ny: ty + 330, hn: 300, pattern };
const run = (s: Sim, sec: number, sp: SprayInput | ((t: number) => SprayInput) = off) => {
  for (let t = 0; t < sec; t += 1 / 60) s.step(1 / 60, typeof sp === 'function' ? sp(t) : sp);
};
const total = (a: Float32Array) => a.reduce((x, y) => x + y, 0);
const filmIn = (s: Sim, x0: number, y0: number, x1: number, y1: number) => {
  let v = 0;
  for (let y = y0; y < y1; y += FC) for (let x = x0; x < x1; x += FC) v += s.film[((y / FC) | 0) * FW + ((x / FC) | 0)];
  return v;
};

describe('water', () => {
  it('runs down the pan and out the drain', () => {
    const s = new Sim(SHIFTS[0]);
    s.w[((450 / CELL) | 0) * GW + ((300 / CELL) | 0)] = 40;
    run(s, 0.5);
    expect(s.drainFlow).toBe(0);
    run(s, 12);
    let inPan = 0;
    for (let i = 0; i < s.w.length; i++) if (s.L.insideG[i]) inPan += s.w[i];
    expect(inPan).toBeLessThan(6);
  });

  it('finds its way out from behind the wheel and round it to the drain', () => {
    const s = new Sim(SHIFTS[0]);
    s.w[((420 / CELL) | 0) * GW + ((620 / CELL) | 0)] = 40;
    run(s, 16);
    let inPan = 0;
    for (let i = 0; i < s.w.length; i++) if (s.L.insideG[i]) inPan += s.w[i];
    expect(inPan).toBeLessThan(8);
  }, 30000);

  it('backs up in the pan while the hose is clogged, then clears with SHOWER on the outlet', () => {
    const s = new Sim(SHIFTS[0]);
    s.clogged = true;
    run(s, 8, spray(300, 500, SHOWER));
    expect(s.backup).toBeGreaterThan(0.3);
    run(s, 3, spray(OUTLET.x, OUTLET.y, SHOWER));
    expect(s.clogged).toBe(false);
    run(s, 14);
    expect(s.backup).toBeLessThan(0.1);
  }, 30000);
});

describe('grime', () => {
  it('paste needs pressure: SHOWER leaves it, a close JET strips it', () => {
    const a = new Sim(SHIFTS[2]);
    const i = ((470 / FC) | 0) * FW + ((128 / FC) | 0);
    const before = a.paste[i];
    expect(before).toBeGreaterThan(0.5);
    run(a, 2, spray(128, 470, SHOWER));
    expect(a.paste[i]).toBeGreaterThan(before * 0.95);
    run(a, 2, spray(128, 470, JET, true));
    expect(a.paste[i]).toBe(0);
  });

  it('rust only lifts with JET at close range', () => {
    const s = new Sim(SHIFTS[3]);
    const r0 = total(s.dRust);
    run(s, 2, (t) => spray(400 + t * 20, DISC.y, FLAT, true));
    run(s, 2, (t) => spray(400 + t * 20, DISC.y, JET));
    expect(total(s.dRust)).toBe(r0);
    run(s, 2, (t) => spray(400 + t * 20, DISC.y, JET, true));
    expect(total(s.dRust)).toBeLessThan(r0 - 60);
  });

  it('runoff redeposits: sludge washed from above leaves film on a clean pan below', () => {
    const s = new Sim(SHIFTS[2]);
    // strip a band clean first
    for (let y = 680; y < 760; y += FC) for (let x = 280; x < 360; x += FC) { const i = (y / FC) * FW + x / FC; s.paste[i] = 0; s.film[i] = 0; }
    expect(filmIn(s, 280, 680, 360, 760)).toBe(0);
    run(s, 6, (t) => spray(150 + ((t * 60) % 200), 600, FLAT));
    run(s, 8);
    expect(filmIn(s, 280, 680, 360, 760)).toBeGreaterThan(20);
  });

  it('order matters: top-down leaves the pan cleaner than bottom-up for the same water', () => {
    const sweep = (rows: number[]) => {
      const s = new Sim(SHIFTS[2]);
      for (const y of rows) run(s, 5, (t) => spray(110 + ((t / 5) * 250), y, FLAT));
      run(s, 10);
      s.computeStats();
      return { pct: s.zonePct[Zone.Floor], gal: s.gallons };
    };
    const rows = [400, 450, 500, 600, 650];
    const down = sweep(rows), up = sweep([...rows].reverse());
    expect(down.gal).toBeCloseTo(up.gal, 5);
    expect(down.pct).toBeGreaterThan(up.pct + 1);
  }, 30000);

  it('MIST rinses film with little water', () => {
    const s = new Sim(SHIFTS[0]);
    const f0 = filmIn(s, 300, 560, 380, 640);
    run(s, 2.5, spray(340, 600, MIST));
    expect(filmIn(s, 300, 560, 380, 640)).toBeLessThan(f0 * 0.25);
    expect(s.gallons).toBeLessThan(0.05);
  });
});

describe('hazards', () => {
  it('spraying the motor housing fills the moisture meter and trips the breaker', () => {
    const s = new Sim(SHIFTS[0]);
    const mx = (MOTOR.x0 + MOTOR.x1) / 2, my = (MOTOR.y0 + MOTOR.y1) / 2;
    run(s, 0.5, spray(mx, my, SHOWER));
    expect(s.moisture).toBeGreaterThan(0.05);
    expect(s.tripped).toBe(false);
    run(s, 6, spray(mx, my, SHOWER));
    expect(s.tripped).toBe(true);
  });

  it('too much debris at once clogs the hose', () => {
    const s = new Sim(SHIFTS[6]);
    for (const d of s.debris.slice(0, 24)) { d.stuck = false; d.x = OUTLET.x + 4; d.y = OUTLET.y - 4; }
    run(s, 0.2);
    expect(s.clogged).toBe(true);
  });
});

describe('machine', () => {
  it('the belt runs leave both pulleys on a tangent', () => {
    for (const run of [0, 1]) {
      const p = beltRun(run, 0), q = beltRun(run, 1), ux = q.x - p.x, uy = q.y - p.y;
      expect(Math.hypot(q.x - DISC.x, q.y - DISC.y)).toBeCloseTo(BELT.r1, 6);
      expect(Math.hypot(p.x - PULLEY.x, p.y - PULLEY.y)).toBeCloseTo(BELT.r2, 6);
      // the run is square to the radius at both ends
      expect(Math.abs(ux * (q.x - DISC.x) + uy * (q.y - DISC.y)) / Math.hypot(ux, uy)).toBeLessThan(1e-6);
      expect(Math.abs(ux * (p.x - PULLEY.x) + uy * (p.y - PULLEY.y)) / Math.hypot(ux, uy)).toBeLessThan(1e-6);
    }
    // it wraps the side of the wheel away from the pulley, the front included
    expect(inWrap(Math.PI / 2)).toBe(true);
    expect(inWrap(Math.atan2(PULLEY.y - DISC.y, PULLEY.x - DISC.x))).toBe(false);
  });
});

describe('grading', () => {
  const z = (v: number, hidden = v) => [0, v, v, v, v, v, hidden];
  it('covers the scale', () => {
    const s = SHIFTS[0];
    expect(gradeOf({ zones: z(60), gallons: 5, minutes: 10, tripped: false }, s)).toBe(0);
    expect(gradeOf({ zones: z(90), gallons: 5, minutes: 10, tripped: false }, s)).toBe(1);
    expect(gradeOf({ zones: z(95), gallons: 9, minutes: 19, tripped: false }, s)).toBe(2);
    expect(gradeOf({ zones: z(99, 20), gallons: 6.5, minutes: 19, tripped: false }, s)).toBe(3);
    expect(gradeOf({ zones: z(100, 50), gallons: 5, minutes: 10, tripped: false }, s)).toBe(3);
    expect(gradeOf({ zones: z(100), gallons: 5, minutes: 10, tripped: false }, s)).toBe(4);
    expect(gradeOf({ zones: z(100), gallons: 5, minutes: 23, tripped: false }, s)).toBe(3);
    expect(gradeOf({ zones: z(100), gallons: 5, minutes: 10, tripped: true }, s)).toBe(0);
  });
});

describe('trigger pressure', () => {
  it('half pressure uses half the water and shifts less paste', () => {
    const full = new Sim(SHIFTS[2]), half = new Sim(SHIFTS[2]);
    const p0 = total(full.paste);
    run(full, 2, spray(300, 640, FLAT, true));
    run(half, 2, { ...spray(300, 640, FLAT, true), pressure: 0.5 });
    expect(half.gallons).toBeCloseTo(full.gallons / 2, 5);
    expect(p0 - total(half.paste)).toBeLessThan(p0 - total(full.paste));
  });
});
