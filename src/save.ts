import { SHIFTS, UNLOCK_GRADE } from './shifts';
import { CHALLENGES, COSMETICS, MILESTONES, SLOTS, STOCK_LOOK, Slot, UPGRADES, UpId, cosmetic } from './progress';
import { MEDALS } from './score';

export interface Best { g: number; gal: number; min: number }
/** Records for one shift. */
export interface ShiftRec {
  /** personal best score, challenge multiplier included */
  score: number;
  /** best shift score before any multiplier */
  top: number;
  /** best performance tier: 0 none, 1 bronze, 2 silver, 3 gold, 4 perfect */
  tier: number;
  medals: string[];
  /** challenges beaten on this shift */
  ch: string[];
  plays: number;
  perfects: number;
}
export interface Career { plays: number; streak: number; bestStreak: number; perfects: number; milestones: string[] }
export interface SaveData {
  best: Record<number, Best>;
  muted: boolean;
  seenHelp: boolean;
  rec: Record<number, ShiftRec>;
  /** Shop Credits on hand, and lifetime earned */
  credits: number;
  earned: number;
  up: Partial<Record<UpId, { own: number; fit: number }>>;
  owned: string[];
  eq: Record<Slot, string>;
  career: Career;
  board: BoardSave;
}
/** Leaderboard identity: a random id that never leaves this browser except to post, the name shown, and the public tag the board knows it by. */
export interface BoardSave { id: string; name: string; tag: string; sent: Record<number, number> }
const KEY = 'swarf.v1';

export function freshSave(): SaveData {
  return {
    best: {}, muted: false, seenHelp: false, rec: {}, credits: 0, earned: 0, up: {}, owned: [], eq: { ...STOCK_LOOK },
    career: { plays: 0, streak: 0, bestStreak: 0, perfects: 0, milestones: [] },
    board: { id: '', name: '', tag: '', sent: {} },
  };
}

const num = (v: unknown, lo: number, hi: number, int = true) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return lo;
  const c = Math.max(lo, Math.min(hi, n));
  return int ? Math.floor(c) : c;
};
const ids = (v: unknown, known: string[]) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && known.includes(x)))] : []);

/** Credits for grades earned before Shop Credits existed, paid once on first load. */
export const BACK_PAY = (g: number) => 30 + 10 * g;

export function loadSave(): SaveData {
  const d = freshSave();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p === 'object') {
        if (p.best && typeof p.best === 'object')
          for (const s of SHIFTS) {
            const b = p.best[s.id];
            if (b && Number.isFinite(b.g) && Number.isFinite(b.gal) && Number.isFinite(b.min)) d.best[s.id] = { g: Math.max(0, Math.min(4, b.g | 0)), gal: +b.gal, min: +b.min };
          }
        d.muted = !!p.muted;
        d.seenHelp = !!p.seenHelp;
        if (p.rec && typeof p.rec === 'object')
          for (const s of SHIFTS) {
            const r = p.rec[s.id];
            if (!r || typeof r !== 'object') continue;
            d.rec[s.id] = {
              score: num(r.score, 0, 1e5), top: num(r.top, 0, 1e5), tier: num(r.tier, 0, 4),
              medals: ids(r.medals, MEDALS.map((m) => m.id)), ch: ids(r.ch, CHALLENGES.map((c) => c.id)),
              plays: num(r.plays, 0, 1e7), perfects: num(r.perfects, 0, 1e7),
            };
          }
        if (p.career && typeof p.career === 'object') {
          const c = p.career;
          d.career = {
            plays: num(c.plays, 0, 1e7), streak: num(c.streak, 0, 1e7), bestStreak: num(c.bestStreak, 0, 1e7), perfects: num(c.perfects, 0, 1e7),
            milestones: ids(c.milestones, MILESTONES.map((m) => m.id)),
          };
        }
        if (p.up && typeof p.up === 'object')
          for (const u of UPGRADES) {
            const v = p.up[u.id];
            if (!v || typeof v !== 'object') continue;
            const own = num(v.own, 0, u.levels.length - 1);
            if (own > 0) d.up[u.id] = { own, fit: num(v.fit, 0, own) };
          }
        d.owned = ids(p.owned, COSMETICS.filter((c) => c.cost > 0 || c.prestige).map((c) => c.id));
        if (p.eq && typeof p.eq === 'object')
          for (const s of SLOTS) {
            const c = cosmetic(p.eq[s]);
            if (c && c.slot === s && (d.owned.includes(c.id) || (c.cost === 0 && !c.prestige))) d.eq[s] = c.id;
          }
        if (p.board && typeof p.board === 'object') {
          const b = p.board, str = (v: unknown, re: RegExp) => (typeof v === 'string' && re.test(v) ? v : '');
          d.board.id = str(b.id, /^[0-9a-f-]{36}$/i);
          d.board.name = d.board.id ? str(b.name, /^[A-Z0-9 .\-]{2,12}$/) : '';
          d.board.tag = d.board.id ? str(b.tag, /^[0-9a-f]{12}$/) : '';
          if (b.sent && typeof b.sent === 'object' && d.board.tag)
            for (const s of SHIFTS) { const v = num(b.sent[s.id], 0, 1e5); if (v) d.board.sent[s.id] = v; }
        }
        if (typeof p.credits === 'number') {
          d.credits = num(p.credits, 0, 1e7);
          d.earned = num(p.earned, d.credits, 1e8);
        } else {
          // a save from before Shop Credits: pay for the grades already on the board
          for (const s of SHIFTS) { const b = d.best[s.id]; if (b && b.g >= UNLOCK_GRADE) d.credits += BACK_PAY(b.g); }
          d.earned = d.credits;
        }
      }
    }
  } catch { /* private mode or corrupt data: start fresh */ }
  return d;
}

export function storeSave(d: SaveData) {
  try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage unavailable */ }
}

/** Keep the better grade; on a tie keep the leaner water figure. */
export function recordBest(d: SaveData, id: number, b: Best) {
  const cur = d.best[id];
  if (!cur || b.g > cur.g || (b.g === cur.g && b.gal < cur.gal)) d.best[id] = b;
}

export const unlocked = (d: SaveData, index: number) => index === 0 || (d.best[SHIFTS[index - 1].id]?.g ?? -1) >= UNLOCK_GRADE;

/** The furthest shift open to play. */
export function currentShift(d: SaveData) {
  let i = 0;
  while (i < SHIFTS.length - 1 && unlocked(d, i + 1)) i++;
  return i;
}
