/**
 * Leaderboard client: signs the board with a name, posts personal bests as they
 * are set, and reads the board. The server is api/board.ts; nothing is sent
 * until the player has chosen a name.
 */
import type { Board } from '../api/board';
import type { SaveData } from './save';
import { SHIFTS } from './shifts';

export type { Board, Row } from '../api/board';
const API = '/api/board';

/** Best scores the board has not seen yet. */
export function unsent(d: SaveData) {
  const out: { shift: number; score: number; tier: number }[] = [];
  for (const s of SHIFTS) {
    const r = d.rec[s.id];
    if (r && r.score > 0 && (!d.board.tag || r.score > (d.board.sent[s.id] ?? 0))) out.push({ shift: s.id, score: r.score, tier: r.tier });
  }
  return out;
}

function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const x = [...b].map((v) => v.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

let inflight: Promise<boolean> | null = null;
/**
 * Post anything new. With a name passed, sign (or rename) first. Resolves false
 * when there is nothing to post under, or the board could not be reached; a
 * failed post is retried on the next call because `sent` only moves on success.
 */
export function syncBoard(d: SaveData, persist: () => void, name?: string): Promise<boolean> {
  const run = async (): Promise<boolean> => {
    if (name) { if (!d.board.id) d.board.id = newId(); }
    else if (!d.board.name || !d.board.id) return false;
    const scores = unsent(d);
    if (!name && !scores.length && d.board.tag) return true;
    const res = await fetch(API, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: d.board.id, name: name ?? d.board.name, scores }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new BoardError(res.status === 400 && j.error === 'bad name' ? 'name' : 'offline');
    d.board.tag = j.tag;
    d.board.name = j.name;
    for (const s of scores) d.board.sent[s.shift] = s.score;
    persist();
    return true;
  };
  // one post at a time; a later call waits for the one in flight
  const p = (inflight ?? Promise.resolve(true)).catch(() => true).then(run);
  inflight = p;
  return p;
}

export class BoardError extends Error {
  constructor(readonly kind: 'name' | 'offline') { super(kind); }
}

export async function readBoard(shift: number, tag: string): Promise<Board> {
  const res = await fetch(`${API}?shift=${shift}${tag ? `&tag=${tag}` : ''}`);
  if (!res.ok) throw new BoardError('offline');
  return res.json();
}
