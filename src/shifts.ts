export interface Shift {
  id: number;
  log: string;
  tunes: number;
  /** 0..1 overall grime load */
  load: number;
  rust: number;
  /** loose abrasive grit and dried swarf crumbs: floats to the drain, loads the hose */
  grit: number;
  /** steel burr curls snagged on the rods and pulley: only a jet knocks them loose */
  curls: number;
  /** real seconds per in-game minute */
  secPerMin: number;
  parGal: number;
  /** debris load the drain hose tolerates before it clogs */
  clogLimit: number;
  deep?: boolean;
}

export const SHIFTS: Shift[] = [
  { id: 1, log: 'TUE. Slow day. 6 tunes.', tunes: 6, load: 0.16, rust: 0.15, grit: 0.5, curls: 0.5, secPerMin: 10, parGal: 6, clogLimit: 1.5 },
  { id: 2, log: 'THU. Rental fleet back. 12 tunes.', tunes: 12, load: 0.3, rust: 0.2, grit: 0.7, curls: 0.8, secPerMin: 11, parGal: 7.5, clogLimit: 1.4 },
  { id: 3, log: 'SAT. 14 inches overnight. 41 tunes.', tunes: 41, load: 0.82, rust: 0.25, grit: 1, curls: 1, secPerMin: 15, parGal: 12, clogLimit: 1.2 },
  { id: 4, log: 'MON. Machine sat wet since Saturday. 9 tunes.', tunes: 9, load: 0.26, rust: 1, grit: 0.4, curls: 0.5, secPerMin: 13, parGal: 9, clogLimit: 1.3 },
  { id: 5, log: 'FRI. Race team drop-off. Fresh side bevels on every pair. 22 tunes.', tunes: 22, load: 0.5, rust: 0.3, grit: 2.2, curls: 0.7, secPerMin: 14, parGal: 10.5, clogLimit: 1.1 },
  { id: 6, log: 'SUN. Thin cover. Rock-burred edges. 31 tunes.', tunes: 31, load: 0.66, rust: 0.45, grit: 0.8, curls: 2.4, secPerMin: 15, parGal: 12, clogLimit: 1.0 },
  { id: 7, log: 'SAT. Spring break. Drain running slow. 48 tunes.', tunes: 48, load: 1, rust: 0.5, grit: 1.3, curls: 1.3, secPerMin: 17, parGal: 14.5, clogLimit: 0.75 },
  { id: 8, log: 'APR 19. Closing day. Deep clean.', tunes: 30, load: 1, rust: 0.9, grit: 1.2, curls: 1.4, secPerMin: 20, parGal: 18, clogLimit: 1.0, deep: true },
];

export const GRADES = ['SEND IT BACK', 'PASSABLE', 'CLEAN', 'SHOP-CLEAN', 'PERFECT'];
export const UNLOCK_GRADE = 2;

export interface Report {
  zones: number[]; // % clean indexed by Zone (1..6)
  gallons: number;
  minutes: number; // in-game minutes since 8:40
  tripped: boolean;
  /** highest motor moisture reading during the shift, 0..1 */
  peakMoisture?: number;
  /** how many times the drain hose clogged */
  clogs?: number;
}

/** Grade 0..4. Hidden spots are optional but required for a Perfect. */
export function gradeOf(r: Report, s: Shift): number {
  if (r.tripped) return 0;
  const main = [1, 2, 3, 4, 5].map((z) => r.zones[z]);
  const avg = main.reduce((a, b) => a + b, 0) / main.length;
  const worst = Math.min(...main);
  const hidden = r.zones[6];
  const onTime = r.minutes <= 20;
  let g = 0;
  if (avg >= 86 && worst >= 70) g = 1;
  if (avg >= 94 && worst >= 85) g = 2;
  if (avg >= 98 && worst >= 95 && r.gallons <= s.parGal * 1.35) g = 3;
  if (avg >= 99.4 && worst >= 98.5 && hidden >= 98 && r.gallons <= s.parGal && onTime) g = 4;
  // finishing early or lean on water lifts a borderline CLEAN to SHOP-CLEAN
  if (g === 2 && avg >= 97 && worst >= 93 && onTime && r.minutes <= 16 && r.gallons <= s.parGal) g = 3;
  return g;
}

export function clockText(minutes: number) {
  const m = Math.floor(40 + minutes);
  const hh = 8 + Math.floor(m / 60), mm = m % 60;
  return `${hh}:${mm < 10 ? '0' : ''}${mm}`;
}
