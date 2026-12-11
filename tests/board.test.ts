import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Db, MAX_SCORE, POST, Post, cleanName, parsePost, readBoard, tagFor, writeScores } from '../api/board';
import { CHALLENGES } from '../src/progress';
import { scoreShift } from '../src/score';
import { freshSave, loadSave } from '../src/save';
import { unsent } from '../src/board';
import { SHIFTS } from '../src/shifts';
import schema from '../db/schema.sql?raw';

const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const post = (n: number, name: string, scores: [number, number, number?][]): Post =>
  ({ id: uuid(n), name, scores: scores.map(([shift, score, tier = 2]) => ({ shift, score, tier })) });

describe('board names', () => {
  it('upper-cases, trims and squeezes what was typed', () => {
    expect(cleanName('  ace   hose ')).toBe('ACE HOSE');
    expect(cleanName('j.r-2')).toBe('J.R-2');
    expect(cleanName('Zoë💦')).toBe('ZO');
  });
  it('refuses names too short, too long or with nothing to read', () => {
    for (const n of ['a', '', '  ', '...', 'ABCDEFGHIJKLM', 42, null]) expect(cleanName(n)).toBeNull();
    expect(cleanName('ABCDEFGHIJKL')).toBe('ABCDEFGHIJKL');
  });
  it('blocks rude names however they are spelled, without catching ordinary ones', () => {
    for (const n of ['FUCK', 'f.u-c k', 'sh1t head', 'SEX', 'big ass', 'n1gga']) expect(cleanName(n)).toBeNull();
    for (const n of ['ESSEX', 'CANAL', 'GRAPE', 'CLASSIC', 'TITAN', 'SCUM-RINSE']) expect(cleanName(n)).not.toBeNull();
  });
});

describe('board posts', () => {
  const ok = { id: uuid(1), name: 'ace', scores: [{ shift: 1, score: 900, tier: 3 }] };
  it('accepts a sound post and cleans the name', () => {
    expect(parsePost(ok)).toEqual({ id: uuid(1), name: 'ACE', scores: [{ shift: 1, score: 900, tier: 3 }] });
  });
  it('refuses anything a real save could not hold', () => {
    const bad = (o: object) => 'error' in parsePost({ ...ok, ...o });
    expect(bad({ id: 'nope' })).toBe(true);
    expect(bad({ name: 'x' })).toBe(true);
    expect(bad({ scores: [{ shift: 9, score: 900, tier: 3 }] })).toBe(true);
    expect(bad({ scores: [{ shift: 1, score: MAX_SCORE + 1, tier: 3 }] })).toBe(true);
    expect(bad({ scores: [{ shift: 1, score: 0, tier: 3 }] })).toBe(true);
    expect(bad({ scores: [{ shift: 1, score: 9.5, tier: 3 }] })).toBe(true);
    expect(bad({ scores: [{ shift: 1, score: 900, tier: 5 }] })).toBe(true);
    expect(bad({ scores: [{ shift: 1, score: 900, tier: 3 }, { shift: 1, score: 901, tier: 3 }] })).toBe(true);
    expect(bad({ scores: Array.from({ length: 9 }, (_, i) => ({ shift: i + 1, score: 1, tier: 0 })) })).toBe(true);
    expect('error' in parsePost('hi')).toBe(true);
  });
  it('caps scores at the best a shift can pay', () => {
    const perfect = scoreShift({ zones: [0, 100, 100, 100, 100, 100, 100], gallons: 1, minutes: 9, tripped: false, peakMoisture: 0, clogs: 0 }, SHIFTS[0], Math.max(...CHALLENGES.map((c) => c.mult)));
    expect(perfect.total).toBe(MAX_SCORE);
    expect(SHIFTS.length).toBe(8);
  });
  it('gives each install a public tag that does not reveal its id', async () => {
    const t = await tagFor(uuid(1));
    expect(t).toMatch(/^[0-9a-f]{12}$/);
    expect(await tagFor(uuid(1).toUpperCase())).toBe(t);
    expect(uuid(1)).not.toContain(t);
  });
});

describe('board database', () => {
  let db: Db;
  beforeEach(async () => {
    const pg = new PGlite();
    await pg.exec(schema);
    db = { query: async (t, p) => (await pg.query<Record<string, unknown>>(t, p)).rows };
  });

  it('ranks a shift best first, sharing ranks on a tie, and finds your row', async () => {
    await writeScores(db, post(1, 'ACE', [[1, 800]]));
    await writeScores(db, post(2, 'BEA', [[1, 950, 3]]));
    await writeScores(db, post(3, 'CAL', [[1, 800], [2, 600]]));
    const b = await readBoard(db, 1, await tagFor(uuid(3)));
    expect(b.total).toBe(3);
    expect(b.rows.map((r) => [r.rank, r.name, r.score])).toEqual([[1, 'BEA', 950], [2, 'ACE', 800], [2, 'CAL', 800]]);
    expect(b.you).toMatchObject({ rank: 2, name: 'CAL', score: 800 });
    expect((await readBoard(db, 2, null)).rows).toHaveLength(1);
    expect((await readBoard(db, 5, null))).toEqual({ shift: 5, total: 0, rows: [], you: null });
  });

  it('only ever raises a score, and renames the player', async () => {
    await writeScores(db, post(1, 'ACE', [[1, 800, 3]]));
    await writeScores(db, post(1, 'ACE II', [[1, 500, 1], [2, 300, 0]]));
    const [one] = (await readBoard(db, 1, null)).rows;
    expect(one).toMatchObject({ name: 'ACE II', score: 800, tier: 3 });
    await writeScores(db, post(1, 'ACE II', [[1, 1000, 4]]));
    expect((await readBoard(db, 1, null)).rows[0]).toMatchObject({ score: 1000, tier: 4 });
  });

  it('adds every best into the career board, counting shifts scored', async () => {
    await writeScores(db, post(1, 'ACE', [[1, 800], [2, 700], [3, 600]]));
    await writeScores(db, post(2, 'BEA', [[1, 1200], [2, 500]]));
    const b = await readBoard(db, 0, await tagFor(uuid(2)));
    expect(b.rows.map((r) => [r.rank, r.name, r.score, r.tier])).toEqual([[1, 'ACE', 2100, 3], [2, 'BEA', 1700, 2]]);
    expect(b.you).toMatchObject({ rank: 2, score: 1700 });
  });

  it('lists the top 50 and still finds you further down', async () => {
    for (let i = 1; i <= 55; i++) await writeScores(db, post(i, `P${i}`, [[4, 1000 - i]]));
    const b = await readBoard(db, 4, await tagFor(uuid(55)));
    expect(b.rows).toHaveLength(50);
    expect(b.total).toBe(55);
    expect(b.you).toMatchObject({ rank: 55, name: 'P55', score: 945 });
  });
});

describe('board handler', () => {
  it('turns a bad request away before touching the database', async () => {
    const r = await POST(new Request('http://x/api/board', { method: 'POST', body: JSON.stringify({ id: 'x' }) }));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: 'bad id' });
    const big = await POST(new Request('http://x/api/board', { method: 'POST', body: 'x'.repeat(5000), headers: { 'content-length': '5000' } }));
    expect(big.status).toBe(413);
  });
});

describe('board identity in the save', () => {
  const store = (v: object) => vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(v), setItem: () => {} });
  afterEach(() => vi.unstubAllGlobals());

  it('keeps a sound identity and what was already posted', () => {
    store({ board: { id: uuid(7), name: 'ACE', tag: 'abcdef123456', sent: { 1: 900, 2: 'x', 9: 5 } } });
    expect(loadSave().board).toEqual({ id: uuid(7), name: 'ACE', tag: 'abcdef123456', sent: { 1: 900 } });
  });
  it('drops a name or tag with no id behind it, and junk of every kind', () => {
    store({ board: { name: 'ACE', tag: 'abcdef123456', sent: { 1: 900 } } });
    expect(loadSave().board).toEqual({ id: '', name: '', tag: '', sent: {} });
    store({ board: { id: 'nope', name: '<script>', tag: 5 } });
    expect(loadSave().board).toEqual({ id: '', name: '', tag: '', sent: {} });
    store({ board: { id: uuid(7), name: 'lower', tag: 'XYZ' } });
    expect(loadSave().board).toMatchObject({ id: uuid(7), name: '', tag: '' });
  });
  it('posts every best until the board has a tag, then only what has improved', () => {
    const d = freshSave();
    d.rec[1] = { score: 900, top: 900, tier: 3, medals: [], ch: [], plays: 1, perfects: 0 };
    d.rec[2] = { score: 0, top: 0, tier: 0, medals: [], ch: [], plays: 1, perfects: 0 };
    d.rec[3] = { score: 400, top: 400, tier: 1, medals: [], ch: [], plays: 1, perfects: 0 };
    d.board.sent = { 1: 900, 3: 400 };
    expect(unsent(d).map((s) => s.shift)).toEqual([1, 3]);
    d.board.tag = 'abcdef123456';
    expect(unsent(d)).toEqual([]);
    d.rec[3].score = 450;
    expect(unsent(d)).toEqual([{ shift: 3, score: 450, tier: 1 }]);
  });
});
