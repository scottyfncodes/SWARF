/**
 * Shift scoring: a 1,000-point breakdown on top of the existing grade.
 * Cleaning quality dominates; water, time and safe-operation points are gated
 * by how clean the machine is, so a quick, dry walk-away never outscores a
 * properly cleaned machine. Pure, so it runs under test.
 */
import { Report, Shift, gradeOf } from './shifts';
import { clamp, smooth } from './util';

export const MAX = { quality: 450, coverage: 200, water: 150, time: 100, safety: 100 } as const;
export type Part = keyof typeof MAX;
export const PARTS: Part[] = ['quality', 'coverage', 'water', 'time', 'safety'];
export const PART_NAMES: Record<Part, string> = {
  quality: 'CLEANING QUALITY', coverage: 'COVERAGE', water: 'WATER', time: 'TIME', safety: 'SAFE OPERATION',
};

/** In-game minutes: the clock starts at 8:40, the store closes at 9:00. */
export const CLOSE_MIN = 20;

export interface Bonus { id: string; name: string; pts: number }
export interface Score {
  grade: number;
  parts: Record<Part, number>;
  /** 0..1, how much of the water, time and safety points the cleaning earned */
  gate: number;
  base: number;
  bonuses: Bonus[];
  /** base + bonuses: what stars, tiers and medals are judged on */
  shift: number;
  mult: number;
  /** shift score times any challenge multiplier: what records keep */
  total: number;
}

const lerpTo = (pts: [number, number][], x: number) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x0, y0] = pts[i - 1];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
};

const main = (r: Report) => [1, 2, 3, 4, 5].map((z) => r.zones[z]);

/** The headline cleanliness figure: mean of the five main zones, pulled down by the worst. */
export function cleanIndex(r: Report) {
  const m = main(r);
  return 0.6 * (m.reduce((a, b) => a + b, 0) / m.length) + 0.4 * Math.min(...m);
}

export function scoreShift(r: Report, s: Shift, mult = 1): Score {
  const grade = gradeOf(r, s);
  const parts: Record<Part, number> = { quality: 0, coverage: 0, water: 0, time: 0, safety: 0 };
  if (r.tripped) return { grade: 0, parts, gate: 0, base: 0, bonuses: [], shift: 0, mult: 1, total: 0 };
  const m = main(r), avg = m.reduce((a, b) => a + b, 0) / m.length;

  // quality: nothing below 70, steepening toward a spotless machine
  parts.quality = MAX.quality * Math.pow(clamp((cleanIndex(r) - 70) / 30), 1.6);

  // coverage: every main zone taken all the way, plus the hidden spots
  const full = m.reduce((a, v) => a + clamp((v - 96) / 3.5), 0) / 5;
  parts.coverage = 110 * full + 90 * Math.pow(clamp(r.zones[6] / 100), 1.5);

  // efficiency only counts on a machine that was actually cleaned
  const gate = smooth(86, 97, avg);
  parts.water = gate * lerpTo([[0.7, 150], [1, 110], [1.35, 45], [2, 0]], r.gallons / s.parGal);
  parts.time = gate * lerpTo([[10, 100], [CLOSE_MIN, 55], [CLOSE_MIN + 6, 0]], r.minutes);
  const peak = r.peakMoisture ?? 0, clogs = r.clogs ?? 0;
  const motor = 60 * (1 - clamp((peak - 0.1) / 0.75));
  const drain = 40 * (clogs === 0 ? 1 : clogs === 1 ? 0.45 : 0);
  parts.safety = gate * (motor + drain);

  for (const p of PARTS) parts[p] = Math.round(parts[p]);
  const base = PARTS.reduce((a, p) => a + parts[p], 0);

  const bonuses: Bonus[] = [];
  if (grade >= 4) bonuses.push({ id: 'perfect', name: 'PERFECT SHIFT', pts: 100 });
  if (grade >= 2 && m.every((v) => v >= 99.5)) bonuses.push({ id: 'sweep', name: 'CLEAN SWEEP', pts: 50 });
  const shift = base + bonuses.reduce((a, b) => a + b.pts, 0);
  const k = grade >= 2 ? mult : 1;
  return { grade, parts, gate, base, bonuses, shift, mult: k, total: Math.round(shift * k) };
}

// ------------------------------------------------------------------ targets

/** Bronze, silver and gold (one to three stars). Harder shifts ask a little less. */
export function targets(s: Shift): [number, number, number] {
  const k = s.deep ? 0.9 : s.load >= 0.8 ? 0.93 : s.load >= 0.5 || s.rust >= 0.9 ? 0.96 : 1;
  return [Math.round((450 * k) / 5) * 5, Math.round((650 * k) / 5) * 5, Math.round((820 * k) / 5) * 5];
}

export const TIERS = ['', 'BRONZE', 'SILVER', 'GOLD', 'PERFECT'];

/** Stars 0..3 from the shift score. A machine has to pass at CLEAN to earn any. */
export function starsFor(sc: Score, s: Shift) {
  if (sc.grade < 2) return 0;
  const t = targets(s);
  return sc.shift >= t[2] ? 3 : sc.shift >= t[1] ? 2 : sc.shift >= t[0] ? 1 : 0;
}

/** Performance tier 0..4: none, bronze, silver, gold, perfect (gold plus a PERFECT grade). */
export const tierFor = (sc: Score, s: Shift) => {
  const st = starsFor(sc, s);
  return st === 3 && sc.grade >= 4 ? 4 : st;
};

// ------------------------------------------------------------------- medals

export interface Medal { id: string; name: string; desc: string; test: (r: Report, sc: Score, s: Shift) => boolean }
export const MEDALS: Medal[] = [
  { id: 'water', name: 'WATER SAVER', desc: 'CLEAN or better on 80% of par water or less', test: (r, sc, s) => sc.grade >= 2 && r.gallons <= s.parGal * 0.8 },
  { id: 'clock', name: 'CLOCK PUNCHER', desc: 'SHOP-CLEAN or better, done by 8:54', test: (r, sc) => sc.grade >= 3 && r.minutes <= 14 },
  { id: 'corners', name: 'NO CORNERS CUT', desc: 'Every zone 98% or better, hidden spots included', test: (r) => !r.tripped && r.zones.slice(1, 7).every((v) => v >= 98) },
  { id: 'shopclean', name: 'SHOP-CLEAN', desc: 'SHOP-CLEAN grade with 430+ quality points', test: (_r, sc) => sc.grade >= 3 && sc.parts.quality >= 430 },
];
