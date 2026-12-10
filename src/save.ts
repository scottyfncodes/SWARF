import { SHIFTS, UNLOCK_GRADE } from './shifts';

export interface Best { g: number; gal: number; min: number }
export interface SaveData { best: Record<number, Best>; muted: boolean; seenHelp: boolean }
const KEY = 'swarf.v1';

export function loadSave(): SaveData {
  const d: SaveData = { best: {}, muted: false, seenHelp: false };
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
