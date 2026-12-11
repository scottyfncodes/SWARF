/**
 * SWARF leaderboard: one Vercel Function over the Neon database in db/schema.sql.
 *
 *   GET  /api/board?shift=0..8&tag=   top 50 for a shift (0 = career, the sum of
 *                                     every shift's best) and the caller's own row
 *   POST /api/board {id, name, scores} sign the board and post best scores
 *
 * A player is an anonymous install. `id` is a random UUID that stays in the
 * browser and is only sent when posting; `tag` is its public fingerprint, so
 * nobody can post as someone else from what the board shows. Scores only go up.
 */
import { neon } from '@neondatabase/serverless';

declare const process: { env: Record<string, string | undefined> };

export const SHIFTS = 8;
/** A shift's best possible score: 1,150 points times the biggest challenge multiplier, 1.25. */
export const MAX_SCORE = 1438;
export const TOP = 50;

/** What the handler needs from a database: parameterised queries that return rows. */
export interface Db {
  query(text: string, params?: unknown[]): Promise<Record<string, unknown>[]>;
}

export interface Row { rank: number; name: string; tag: string; score: number; tier: number }
export interface Board { shift: number; total: number; rows: Row[]; you: Row | null }

// ---------------------------------------------------------------- validation

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TAG = /^[0-9a-f]{12}$/;

/**
 * Names the board will not show. ANYWHERE words are checked with spaces dropped and
 * leetspeak undone, so F.U-C K is caught; WORDS are short ones that sit inside
 * ordinary names (ESSEX, CANAL, GRAPE), so only a whole word counts.
 */
const ANYWHERE = ['fuck', 'shit', 'cunt', 'nigg', 'whore', 'slut', 'bitch', 'pussy', 'penis', 'vagina', 'retard', 'hitler', 'porn', 'asshole', 'twat', 'tranny', 'faggot', 'kike'];
const WORDS = ['sex', 'anal', 'arse', 'ass', 'spic', 'rape', 'rapist', 'cock', 'dick', 'wank', 'fag', 'chink', 'cum', 'tit', 'tits', 'nazi', 'kkk', 'jizz'];
const unleet = (s: string) => s.toLowerCase().replace(/[013457]/g, (c) => 'oieast'['013457'.indexOf(c)]);

/** The board name for what a player typed, or null when it cannot be used. */
export function cleanName(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const n = v.toUpperCase().replace(/[^A-Z0-9 .\-]/g, '').replace(/\s+/g, ' ').trim();
  if (n.length < 2 || n.length > 12 || !/[A-Z0-9]/.test(n)) return null;
  const flat = unleet(n).replace(/[^a-z]/g, ''), words = unleet(n).split(/[^a-z]+/);
  if (ANYWHERE.some((w) => flat.includes(w)) || words.some((w) => WORDS.includes(w))) return null;
  return n;
}

export interface Post { id: string; name: string; scores: { shift: number; score: number; tier: number }[] }

/** Check a POST body; an error message says what was wrong. */
export function parsePost(b: unknown): Post | { error: string } {
  if (!b || typeof b !== 'object') return { error: 'bad body' };
  const o = b as Record<string, unknown>;
  if (typeof o.id !== 'string' || !UUID.test(o.id)) return { error: 'bad id' };
  const name = cleanName(o.name);
  if (!name) return { error: 'bad name' };
  if (!Array.isArray(o.scores) || o.scores.length > SHIFTS) return { error: 'bad scores' };
  const seen = new Set<number>(), scores: Post['scores'] = [];
  for (const s of o.scores) {
    if (!s || typeof s !== 'object') return { error: 'bad scores' };
    const { shift, score, tier } = s as Record<string, unknown>;
    if (!Number.isInteger(shift) || (shift as number) < 1 || (shift as number) > SHIFTS || seen.has(shift as number)) return { error: 'bad shift' };
    if (!Number.isInteger(score) || (score as number) < 1 || (score as number) > MAX_SCORE) return { error: 'bad score' };
    if (!Number.isInteger(tier) || (tier as number) < 0 || (tier as number) > 4) return { error: 'bad tier' };
    seen.add(shift as number);
    scores.push({ shift: shift as number, score: score as number, tier: tier as number });
  }
  return { id: o.id.toLowerCase(), name, scores };
}

export async function tagFor(id: string) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id.toLowerCase())));
  return [...h.slice(0, 6)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// ------------------------------------------------------------------- queries

/** Best score per player for one shift, or the career sum when shift is 0. `tier` is shifts scored on the career board. */
const ranked = (shift: number) =>
  shift
    ? `SELECT p.name, p.tag, s.score, s.tier::int AS tier, s.at FROM scores s JOIN players p ON p.id = s.player_id WHERE s.shift = ${shift}`
    : `SELECT p.name, p.tag, t.score, t.tier, t.at FROM (SELECT player_id, sum(score)::int AS score, count(*)::int AS tier, max(at) AS at FROM scores GROUP BY player_id) t JOIN players p ON p.id = t.player_id`;

const row = (r: Record<string, unknown>): Row => ({ rank: Number(r.rank), name: String(r.name), tag: String(r.tag), score: Number(r.score), tier: Number(r.tier) });

export async function readBoard(db: Db, shift: number, tag: string | null): Promise<Board> {
  // equal scores share a rank; the earlier score is listed first
  const base = `WITH b AS (${ranked(shift)}), r AS (SELECT *, rank() OVER (ORDER BY score DESC)::int AS rank FROM b)`;
  const [rows, [count], mine] = await Promise.all([
    db.query(`${base} SELECT rank, name, tag, score, tier FROM r ORDER BY score DESC, at ASC, tag LIMIT ${TOP}`),
    db.query(`SELECT count(*)::int AS n FROM (${ranked(shift)}) b`),
    tag ? db.query(`${base} SELECT rank, name, tag, score, tier FROM r WHERE tag = $1`, [tag]) : Promise.resolve([]),
  ]);
  return { shift, total: Number(count?.n ?? 0), rows: rows.map(row), you: mine[0] ? row(mine[0]) : null };
}

export async function writeScores(db: Db, p: Post) {
  const tag = await tagFor(p.id);
  await db.query(
    `INSERT INTO players (id, tag, name) VALUES ($1, $2, $3)
     ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, updated_at = now()`,
    [p.id, tag, p.name],
  );
  if (p.scores.length)
    await db.query(
      `INSERT INTO scores (player_id, shift, score, tier)
       SELECT $1::uuid, x.shift, x.score, x.tier
       FROM unnest($2::smallint[], $3::int[], $4::smallint[]) AS x (shift, score, tier)
       ON CONFLICT (player_id, shift) DO UPDATE SET
         score = GREATEST(scores.score, EXCLUDED.score),
         tier = GREATEST(scores.tier, EXCLUDED.tier),
         at = CASE WHEN EXCLUDED.score > scores.score THEN now() ELSE scores.at END`,
      [p.id, p.scores.map((s) => s.shift), p.scores.map((s) => s.score), p.scores.map((s) => s.tier)],
    );
  return tag;
}

// ------------------------------------------------------------------- handler

const json = (body: unknown, status = 200, cache = 'no-store') =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache } });

function database(): Db | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  const sql = neon(url);
  return { query: (text, params) => sql.query(text, params ?? []) as Promise<Record<string, unknown>[]> };
}

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const shift = Number(q.get('shift') ?? 0);
  if (!Number.isInteger(shift) || shift < 0 || shift > SHIFTS) return json({ error: 'bad shift' }, 400);
  const t = q.get('tag');
  const tag = t && TAG.test(t) ? t : null;
  const db = database();
  if (!db) return json({ error: 'board offline' }, 503);
  try {
    // a board with your own row on it is yours alone; the public one can sit at the edge briefly
    return json(await readBoard(db, shift, tag), 200, tag ? 'no-store' : 'public, s-maxage=15, stale-while-revalidate=60');
  } catch (e) {
    console.error('board read', e);
    return json({ error: 'board unavailable' }, 502);
  }
}

export async function POST(req: Request) {
  if (Number(req.headers.get('content-length') ?? 0) > 4096) return json({ error: 'too large' }, 413);
  let body: unknown;
  try { body = JSON.parse(await req.text()); } catch { return json({ error: 'bad json' }, 400); }
  const p = parsePost(body);
  if ('error' in p) return json(p, 400);
  const db = database();
  if (!db) return json({ error: 'board offline' }, 503);
  try {
    return json({ tag: await writeScores(db, p), name: p.name });
  } catch (e) {
    console.error('board write', e);
    return json({ error: 'board unavailable' }, 502);
  }
}
