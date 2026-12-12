/**
 * Career progression: Shop Credits, equipment upgrades, sprayer cosmetics,
 * replay challenges and milestones. Pure data and rules over SaveData, so it
 * runs under test; main.ts persists and presents it.
 */
import type { SaveData, ShiftRec } from './save';
import { recordBest } from './save';
import { MEDALS, Score, scoreShift, tierFor } from './score';
import { Report, SHIFTS, Shift, UNLOCK_GRADE } from './shifts';
import { Kit, STOCK } from './sim';

// =================================================================== helpers

/** Shifts passed at CLEAN or better. */
export const clearedCount = (d: SaveData) => SHIFTS.filter((s) => (d.best[s.id]?.g ?? -1) >= UNLOCK_GRADE).length;
export const isCleared = (d: SaveData, id: number) => (d.best[id]?.g ?? -1) >= UNLOCK_GRADE;
export const careerScore = (d: SaveData) => SHIFTS.reduce((a, s) => a + (d.rec[s.id]?.score ?? 0), 0);
export const medalCount = (d: SaveData) => SHIFTS.reduce((a, s) => a + (d.rec[s.id]?.medals.length ?? 0), 0);
const tierCount = (d: SaveData, t: number) => SHIFTS.filter((s) => (d.rec[s.id]?.tier ?? 0) >= t).length;

/** Something the player has to have done. */
export type Req = { cleared: number } | { milestone: string };
export function reqMet(d: SaveData, r?: Req) {
  if (!r) return true;
  if ('cleared' in r) return clearedCount(d) >= r.cleared;
  return d.career.milestones.includes(r.milestone);
}
export function reqText(r: Req) {
  if ('cleared' in r) return r.cleared >= SHIFTS.length ? 'PASS EVERY SHIFT' : `PASS SHIFT ${r.cleared}`;
  return MILESTONES.find((m) => m.id === r.milestone)?.name ?? r.milestone.toUpperCase();
}

// ================================================================== upgrades

export type UpId = 'head' | 'flow' | 'wand' | 'doser' | 'drain' | 'light';
export interface Effect { t: string; bad?: boolean }
export interface Upgrade {
  id: UpId;
  cat: string;
  name: string;
  blurb: string;
  /** level names, index 0 is stock */
  levels: string[];
  /** cost of each level above stock */
  costs: number[];
  /** what a level does, one line per effect; tradeoffs are marked bad */
  effects: (lv: number) => Effect[];
}
/** Higher levels are only stocked once the campaign gets that far, so early shifts cannot be bought out. */
export const LEVEL_REQ: Req[] = [{ cleared: 0 }, { cleared: 0 }, { cleared: 3 }, { cleared: 6 }];

const pct = (v: number) => `${Math.round(v * 100)}%`;
export const UPGRADES: Upgrade[] = [
  {
    id: 'head', cat: 'PRESSURE', name: 'PRESSURE HEAD', blurb: 'Tighter brass orifice. Hits harder and carries further, with a narrower fan.',
    levels: ['STOCK HEAD', 'BRASS ORIFICE', 'HIGH-IMPACT', 'PRO HEAD'], costs: [120, 260, 480],
    effects: (l) => [{ t: `${pct(0.07 * l)} harder impact` }, { t: `${pct(0.06 * l)} more reach` }, { t: `${pct(0.07 * l)} narrower FLAT fan`, bad: true }],
  },
  {
    id: 'flow', cat: 'WATER', name: 'FLOW RESTRICTOR', blurb: 'Water-saving insert in the quick-connect. Less water, less shove behind it.',
    levels: ['NO INSERT', '2.6 GPM', '2.3 GPM', '2.0 GPM'], costs: [100, 220, 420],
    effects: (l) => [{ t: `${pct(0.1 * l)} less water drawn` }, { t: `${pct(0.12 * l)} less flushing push`, bad: true }, { t: `${pct(0.02 * l)} less impact`, bad: true }],
  },
  {
    id: 'wand', cat: 'CONTROL', name: 'SPRAY WAND', blurb: 'Extension between grip and head. Gets in closer and steeper, and stays there longer.',
    levels: ['NO WAND', '9 IN WAND', '16 IN WAND', '24 IN WAND'], costs: [90, 200, 380],
    effects: (l) => [{ t: `${pct(0.18 * l)} faster to move in close` }, { t: 'Steeper angle into the wheel holes and pulley' }, { t: `Backs off ${pct(0.2 * l)} slower`, bad: true }],
  },
  {
    id: 'doser', cat: 'CLEANING', name: 'DEGREASER DOSER', blurb: 'Hose-end siphon that meters shop degreaser into the rinse water.',
    levels: ['PLAIN WATER', '1:64 MIX', '1:32 MIX', '1:16 MIX'], costs: [150, 320, 560],
    effects: (l) => [{ t: `Swarf paste breaks loose at ${pct(0.08 * l)} less pressure` }, { t: `${pct(0.1 * l)} faster film rinse` }],
  },
  {
    id: 'drain', cat: 'DRAIN', name: 'DRAIN HOSE', blurb: 'Wider bore on the outlet hose. Takes more grit before it plugs and flushes faster.',
    levels: ['3/4 IN BORE', '7/8 IN BORE', '1 IN BORE', '1-1/4 IN BORE'], costs: [80, 180, 340],
    effects: (l) => [{ t: `${pct(0.15 * l)} more grit before it clogs` }, { t: `Clears with ${(1.5 - 0.25 * l).toFixed(2)} s of SHOWER` }],
  },
  {
    id: 'light', cat: 'INSPECTION', name: 'INSPECTION LIGHT', blurb: 'See what is left before the manager does.',
    levels: ['SHOP LIGHTS', 'CLIP LIGHT', 'RAKING LIGHT'], costs: [140, 360],
    effects: (l) => (l === 0 ? [{ t: 'Overhead lights only' }] : l === 1 ? [{ t: 'Live clean % for every zone' }] : [{ t: 'Live clean % for every zone' }, { t: 'LAMP: rakes light across the pan to show residue (20 s recharge)' }]),
  },
];
export const upgrade = (id: UpId) => UPGRADES.find((u) => u.id === id)!;
export const fitted = (d: SaveData, id: UpId) => d.up[id]?.fit ?? 0;
export const owned = (d: SaveData, id: UpId) => d.up[id]?.own ?? 0;

/** What the next level costs, and whether it can be bought now. */
export function nextLevel(d: SaveData, id: UpId) {
  const u = upgrade(id), lv = owned(d, id) + 1;
  if (lv >= u.levels.length) return null;
  const req = LEVEL_REQ[lv];
  return { lv, cost: u.costs[lv - 1], req, open: reqMet(d, req), afford: d.credits >= u.costs[lv - 1] };
}

export function buyUpgrade(d: SaveData, id: UpId) {
  const n = nextLevel(d, id);
  if (!n || !n.open || !n.afford) return false;
  d.credits -= n.cost;
  d.up[id] = { own: n.lv, fit: n.lv };
  return true;
}

/** Fit any owned level, stock included: different setups suit different shifts. */
export function fitUpgrade(d: SaveData, id: UpId, lv: number) {
  if (lv < 0 || lv > owned(d, id)) return false;
  d.up[id] = { own: owned(d, id), fit: lv };
  return true;
}

export interface Loadout {
  sim: Kit;
  /** nozzle handling in main.ts */
  walkIn: number; nearH: number; nearD: number; backOff: number;
  /** inspection light level 0..2 */
  light: number;
}

export function loadout(d: SaveData): Loadout {
  const h = fitted(d, 'head'), f = fitted(d, 'flow'), w = fitted(d, 'wand'), g = fitted(d, 'doser'), dr = fitted(d, 'drain');
  const sim: Kit = {
    ...STOCK,
    power: (1 + 0.07 * h) * (1 - 0.02 * f),
    reach: 1 + 0.06 * h,
    fan: 1 - 0.07 * h,
    gpm: 1 - 0.1 * f,
    push: 1 - 0.12 * f,
    bite: 1 - 0.08 * g,
    rinse: 1 + 0.1 * g,
    drain: 1 + 0.15 * dr,
    flush: 1.5 - 0.25 * dr,
  };
  return { sim, walkIn: 0.75 * (1 - 0.18 * w), nearH: 170 - 14 * w, nearD: 236 - 18 * w, backOff: 1 + 0.2 * w, light: fitted(d, 'light') };
}

// ================================================================= cosmetics

export type Slot = 'body' | 'accent' | 'head' | 'grip' | 'hose' | 'decal' | 'hat' | 'face' | 'charm';
export const SLOTS: Slot[] = ['body', 'accent', 'head', 'grip', 'hose', 'decal', 'hat', 'face', 'charm'];
export const SLOT_NAMES: Record<Slot, string> = { body: 'BODY', accent: 'ACCENTS', head: 'NOZZLE', grip: 'GRIP', hose: 'HOSE', decal: 'DECAL', hat: 'HATS', face: 'FACE', charm: 'CHARMS' };
export type Finish = 'satin' | 'matte' | 'metal' | 'chrome';

export interface Cosmetic {
  id: string;
  slot: Slot;
  name: string;
  /** main colour (swatch) */
  c: string;
  /** second colour where the style uses one */
  c2?: string;
  finish?: Finish;
  /** pattern for the head, grip, hose or decal; skin for the body; the shape of a hat, face or charm */
  style?: string;
  /** one line of shop-floor commentary on the bench */
  quip?: string;
  cost: number;
  req?: Req;
  /** earned, never sold */
  prestige?: boolean;
}

export const COSMETICS: Cosmetic[] = [
  { id: 'body-stock', slot: 'body', name: 'SHOP GREY', c: '#a6abb0', finish: 'satin', cost: 0 },
  { id: 'body-matte', slot: 'body', name: 'MATTE BLACK', c: '#2c2e31', finish: 'matte', cost: 60 },
  { id: 'body-yellow', slot: 'body', name: 'SAFETY YELLOW', c: '#f2c500', finish: 'satin', cost: 80 },
  { id: 'body-lime', slot: 'body', name: 'MACHINE LIME', c: '#86d400', finish: 'satin', cost: 100 },
  { id: 'body-red', slot: 'body', name: 'HYDRANT RED', c: '#c8261c', finish: 'satin', cost: 100 },
  { id: 'body-alu', slot: 'body', name: 'BRUSHED ALUMINIUM', c: '#c4c9ce', finish: 'metal', cost: 180, req: { cleared: 3 } },
  { id: 'body-gun', slot: 'body', name: 'GUNMETAL', c: '#5a6068', finish: 'metal', cost: 220, req: { cleared: 5 } },
  { id: 'body-chrome', slot: 'body', name: 'SHOWROOM CHROME', c: '#e8edf2', finish: 'chrome', cost: 0, prestige: true, req: { milestone: 'spotless' } },
  { id: 'body-banana', slot: 'body', name: 'RIPE BANANA', c: '#f4d43a', finish: 'satin', style: 'banana', cost: 90, quip: 'Do not leave it in the van.' },
  { id: 'body-cow', slot: 'body', name: 'HOLSTEIN', c: '#f3f1ea', c2: '#17171a', finish: 'satin', style: 'cow', cost: 120, quip: 'Moo-ves a lot of water.' },
  { id: 'body-camo', slot: 'body', name: 'CAMO', c: '#5d6b3a', finish: 'matte', style: 'camo', cost: 120, quip: 'Hides nothing. Especially not grime.' },
  { id: 'body-leopard', slot: 'body', name: 'LEOPARD', c: '#dea24c', c2: '#2a1a0c', finish: 'satin', style: 'leopard', cost: 160, quip: 'Can a sprayer change its spots? No.' },
  { id: 'body-rainbow', slot: 'body', name: 'DOUBLE RAINBOW', c: '#ff4d4d', finish: 'satin', style: 'rainbow', cost: 200, quip: 'All the way across the grinder.' },
  { id: 'body-galaxy', slot: 'body', name: 'GALAXY', c: '#170f36', finish: 'satin', style: 'galaxy', cost: 260, req: { cleared: 3 }, quip: 'Sprays in a vacuum. Technically.' },
  { id: 'body-neon', slot: 'body', name: 'NEON NIGHTS', c: '#1b1424', c2: '#ff3bd4', finish: 'matte', style: 'neon', cost: 320, req: { cleared: 4 }, quip: 'Open all night. Unlike the shop.' },
  { id: 'body-disco', slot: 'body', name: 'DISCO BALL', c: '#c8cdd4', finish: 'chrome', style: 'disco', cost: 420, req: { cleared: 5 }, quip: 'Throws light on every dirty corner.' },

  { id: 'accent-stock', slot: 'accent', name: 'HI-VIS ORANGE', c: '#f26a00', finish: 'satin', cost: 0 },
  { id: 'accent-lime', slot: 'accent', name: 'LIME', c: '#8fe000', finish: 'satin', cost: 50 },
  { id: 'accent-yellow', slot: 'accent', name: 'YELLOW', c: '#f2c500', finish: 'satin', cost: 50 },
  { id: 'accent-red', slot: 'accent', name: 'RED', c: '#d42a1e', finish: 'satin', cost: 50 },
  { id: 'accent-blue', slot: 'accent', name: 'SERVICE BLUE', c: '#1f63d6', finish: 'satin', cost: 60 },
  { id: 'accent-brass', slot: 'accent', name: 'BRASS', c: '#c99a3c', finish: 'metal', cost: 150, req: { cleared: 4 } },
  { id: 'accent-gold', slot: 'accent', name: 'GOLD', c: '#f0c040', finish: 'chrome', cost: 0, prestige: true, req: { milestone: 'allgold' } },

  { id: 'head-stock', slot: 'head', name: 'KNURLED BLACK', c: '#2a2c2f', style: 'knurl', cost: 0 },
  { id: 'head-bumper', slot: 'head', name: 'RED BUMPER', c: '#b8231a', style: 'bumper', cost: 70 },
  { id: 'head-steel', slot: 'head', name: 'STAINLESS', c: '#b9bec4', style: 'steel', cost: 140 },
  { id: 'head-brass', slot: 'head', name: 'SOLID BRASS', c: '#c99a3c', style: 'steel', cost: 200, req: { cleared: 6 } },
  { id: 'head-mirror', slot: 'head', name: 'MIRROR BEZEL', c: '#eef2f6', style: 'mirror', cost: 0, prestige: true, req: { milestone: 'fullrack' } },

  { id: 'grip-stock', slot: 'grip', name: 'RUBBER OVERMOULD', c: '#2c2e31', style: 'rubber', cost: 0 },
  { id: 'grip-tape', slot: 'grip', name: 'FRICTION TAPE', c: '#1c1d1f', style: 'tape', cost: 40 },
  { id: 'grip-hockey', slot: 'grip', name: 'WHITE CLOTH TAPE', c: '#e9e7df', style: 'tape', cost: 60 },
  { id: 'grip-stipple', slot: 'grip', name: 'ORANGE STIPPLE', c: '#e8620a', style: 'stipple', cost: 70 },
  { id: 'grip-leather', slot: 'grip', name: 'LEATHER WRAP', c: '#7a4a28', style: 'leather', cost: 160, req: { cleared: 5 } },

  { id: 'hose-stock', slot: 'hose', name: 'GARDEN GREEN', c: '#1f6b34', style: 'garden', cost: 0 },
  { id: 'hose-black', slot: 'hose', name: 'BLACK RUBBER', c: '#232427', style: 'smooth', cost: 40 },
  { id: 'hose-red', slot: 'hose', name: 'RED RUBBER', c: '#b0261d', style: 'smooth', cost: 50 },
  { id: 'hose-blue', slot: 'hose', name: 'COLD-WATER BLUE', c: '#2257b8', style: 'garden', cost: 50 },
  { id: 'hose-yellow', slot: 'hose', name: 'YELLOW', c: '#e0b400', style: 'garden', cost: 60 },
  { id: 'hose-braid', slot: 'hose', name: 'CLEAR BRAID', c: '#a9d8b0', style: 'braid', cost: 120 },
  { id: 'hose-steel', slot: 'hose', name: 'STEEL BRAID', c: '#9aa1a8', style: 'steel', cost: 0, prestige: true, req: { milestone: 'closing' } },

  { id: 'decal-none', slot: 'decal', name: 'BARE', c: '#6a6f75', style: 'none', cost: 0 },
  { id: 'decal-stencil', slot: 'decal', name: 'SWARF STENCIL', c: '#111111', style: 'stencil', cost: 60 },
  { id: 'decal-hazard', slot: 'decal', name: 'HAZARD BAND', c: '#f2c500', c2: '#111111', style: 'hazard', cost: 70 },
  { id: 'decal-flake', slot: 'decal', name: 'SNOWFLAKE', c: '#ffffff', style: 'flake', cost: 80 },
  { id: 'decal-pin', slot: 'decal', name: 'PINSTRIPE', c: '#f0c040', style: 'pin', cost: 90 },
  { id: 'decal-checker', slot: 'decal', name: 'RACE CHECKER', c: '#111111', c2: '#f4f4f0', style: 'checker', cost: 110, req: { cleared: 4 } },
  { id: 'decal-tag', slot: 'decal', name: "INSPECTOR'S TAG", c: '#8fe000', style: 'tag', cost: 0, prestige: true, req: { milestone: 'oncall' } },
  { id: 'decal-flames', slot: 'decal', name: 'HOT ROD FLAMES', c: '#ff7a12', c2: '#ffe14a', style: 'flames', cost: 120, quip: 'Adds 0 PSI. Feels like 40.' },

  { id: 'hat-none', slot: 'hat', name: 'BAREHEADED', c: '#6a6f75', style: 'none', cost: 0 },
  { id: 'hat-hard', slot: 'hat', name: 'HARD HAT', c: '#f2c500', style: 'hard', cost: 50, quip: 'Rated for falling swarf.' },
  { id: 'hat-party', slot: 'hat', name: 'PARTY HAT', c: '#1fb6ff', c2: '#ffd23f', style: 'party', cost: 60, quip: 'Every clean shift is a party.' },
  { id: 'hat-toque', slot: 'hat', name: 'POM-POM TOQUE', c: '#d42a1e', c2: '#f4f2ea', style: 'toque', cost: 70, quip: 'Lift-line approved.' },
  { id: 'hat-cone', slot: 'hat', name: 'TRAFFIC CONE', c: '#ff6a13', style: 'cone', cost: 80, quip: 'Wet floor. Probably.' },
  { id: 'hat-propeller', slot: 'hat', name: 'PROPELLER CAP', c: '#e23b3b', c2: '#2b6fe0', style: 'propeller', cost: 110, quip: 'Spins faster under pressure.' },
  { id: 'hat-chef', slot: 'hat', name: "CHEF'S TOQUE", c: '#f6f6f2', style: 'chef', cost: 120, quip: 'Tonight: edge grinder au jus.' },
  { id: 'hat-cowboy', slot: 'hat', name: 'TEN-GALLON', c: '#8a5a2b', style: 'cowboy', cost: 140, quip: 'Ten gallons is well over par.' },
  { id: 'hat-top', slot: 'hat', name: 'TOP HAT', c: '#1a1a1d', c2: '#a3172a', style: 'top', cost: 160, req: { cleared: 2 }, quip: 'Black tie. Rubber boots.' },
  { id: 'hat-viking', slot: 'hat', name: 'VIKING HELMET', c: '#9aa1a8', c2: '#efe6cf', style: 'viking', cost: 220, req: { cleared: 5 }, quip: 'Raids the drain trap.' },
  { id: 'hat-crown', slot: 'hat', name: 'CROWN', c: '#f0c040', style: 'crown', cost: 0, prestige: true, req: { milestone: 'perfect' }, quip: 'Heavy is the head that sprays PERFECT.' },

  { id: 'face-none', slot: 'face', name: 'BARE FACE', c: '#6a6f75', style: 'none', cost: 0 },
  { id: 'face-googly', slot: 'face', name: 'GOOGLY EYES', c: '#ffffff', style: 'googly', cost: 40, quip: 'They see every missed spot.' },
  { id: 'face-stache', slot: 'face', name: 'HANDLEBAR', c: '#7a4a22', style: 'stache', cost: 60, quip: 'Waxed. Ironic.' },
  { id: 'face-3d', slot: 'face', name: '3D GLASSES', c: '#f4f4f0', style: '3d', cost: 70, quip: 'The grime pops right out at you.' },
  { id: 'face-aviators', slot: 'face', name: 'AVIATORS', c: '#c9a24a', style: 'aviators', cost: 90, quip: 'I feel the need. The need for steam.' },
  { id: 'face-monocle', slot: 'face', name: 'MONOCLE', c: '#c99a3c', style: 'monocle', cost: 100, quip: 'Quite filthy, old bean.' },
  { id: 'face-stars', slot: 'face', name: 'STAR SHADES', c: '#ff3aa8', style: 'stars', cost: 110, quip: 'Main character energy.' },
  { id: 'face-hearts', slot: 'face', name: 'HEART SHADES', c: '#ff2d55', style: 'hearts', cost: 110, quip: 'In love with a clean drain.' },
  { id: 'face-groucho', slot: 'face', name: 'GROUCHO', c: '#111111', style: 'groucho', cost: 120, quip: 'Nobody will ever know it is you.' },
  { id: 'face-goggles', slot: 'face', name: 'SKI GOGGLES', c: '#1f63d6', style: 'goggles', cost: 140, req: { cleared: 3 }, quip: 'Bluebird day in the back room.' },

  { id: 'charm-none', slot: 'charm', name: 'NO CHARM', c: '#6a6f75', style: 'none', cost: 0 },
  { id: 'charm-pine', slot: 'charm', name: 'PINE FRESHENER', c: '#1f8f3a', style: 'pine', cost: 40, quip: 'For the drain trap. Not strong enough.' },
  { id: 'charm-duck', slot: 'charm', name: 'RUBBER DUCK', c: '#ffd400', style: 'duck', cost: 60, quip: 'Finally, a coworker who likes water.' },
  { id: 'charm-ski', slot: 'charm', name: 'MINI SKI', c: '#1f63d6', style: 'ski', cost: 70, quip: 'Tuned by hand. Very small hands.' },
  { id: 'charm-dice', slot: 'charm', name: 'FUZZY DICE', c: '#ff5fa2', style: 'dice', cost: 90, quip: 'Roll for coverage.' },
  { id: 'charm-cowbell', slot: 'charm', name: 'COWBELL', c: '#c99a3c', style: 'cowbell', cost: 100, quip: 'Needs more of it.' },
  { id: 'charm-disco', slot: 'charm', name: 'MINI DISCO BALL', c: '#c8cdd4', style: 'disco', cost: 130, req: { cleared: 2 }, quip: 'A pocket-sized Friday.' },
];
export const cosmetic = (id: string) => COSMETICS.find((c) => c.id === id);
export const STOCK_LOOK: Record<Slot, string> = { body: 'body-stock', accent: 'accent-stock', head: 'head-stock', grip: 'grip-stock', hose: 'hose-stock', decal: 'decal-none', hat: 'hat-none', face: 'face-none', charm: 'charm-none' };

/** A set dresses only the parts it names; anything else stays as it is. */
export interface CosSet { id: string; name: string; blurb: string; items: Partial<Record<Slot, string>>; req?: Req; prestige?: boolean }
export const SETS: CosSet[] = [
  { id: 'set-stock', name: 'SHOP ISSUE', blurb: 'What came in the box.', items: STOCK_LOOK },
  { id: 'set-machine', name: 'MATCHED', blurb: 'Same lime as the grinder.', items: { body: 'body-lime', accent: 'accent-stock', head: 'head-stock', grip: 'grip-tape', hose: 'hose-braid', decal: 'decal-stencil' } },
  { id: 'set-rental', name: 'RENTAL FLEET', blurb: 'Hard to lose, harder to break.', items: { body: 'body-yellow', accent: 'accent-blue', head: 'head-bumper', grip: 'grip-stipple', hose: 'hose-blue', decal: 'decal-hazard' } },
  { id: 'set-race', name: 'RACE ROOM', blurb: 'For the team that wants 88° by Friday.', items: { body: 'body-matte', accent: 'accent-red', head: 'head-steel', grip: 'grip-hockey', hose: 'hose-black', decal: 'decal-checker' }, req: { cleared: 4 } },
  { id: 'set-closing', name: 'CLOSING DAY', blurb: 'Brass and leather for the last shift of the season.', items: { body: 'body-gun', accent: 'accent-brass', head: 'head-brass', grip: 'grip-leather', hose: 'hose-steel', decal: 'decal-pin' }, req: { milestone: 'closing' } },
  { id: 'set-spotless', name: 'SPOTLESS', blurb: 'Earned, not bought.', items: { body: 'body-chrome', accent: 'accent-gold', head: 'head-mirror', grip: 'grip-leather', hose: 'hose-steel', decal: 'decal-tag', hat: 'hat-crown' }, prestige: true },
  { id: 'set-skibum', name: 'SKI BUM', blurb: 'Living in the van, cleaning the grinder for a pass.', items: { body: 'body-rainbow', hat: 'hat-toque', face: 'face-goggles', charm: 'charm-ski', decal: 'decal-flake' } },
  { id: 'set-rodeo', name: 'RODEO', blurb: 'Eight seconds on the edge grinder.', items: { body: 'body-cow', grip: 'grip-leather', hat: 'hat-cowboy', face: 'face-stache', charm: 'charm-cowbell' } },
  { id: 'set-hotrod', name: 'HOT ROD', blurb: 'Zero to clean in a quarter mile.', items: { body: 'body-matte', accent: 'accent-red', decal: 'decal-flames', face: 'face-aviators', charm: 'charm-dice' } },
  { id: 'set-rave', name: 'AFTER HOURS', blurb: 'The lights are off but the party is on.', items: { body: 'body-neon', accent: 'accent-blue', hat: 'hat-party', face: 'face-stars', charm: 'charm-duck' } },
  { id: 'set-disco', name: 'DISCO INFERNO', blurb: 'Burn, baby, burn. Not the motor.', items: { body: 'body-disco', accent: 'accent-yellow', hat: 'hat-top', face: 'face-hearts', charm: 'charm-disco' } },
];
const setSlots = (s: CosSet) => SLOTS.filter((sl) => s.items[sl]);
/** Whether the sprayer is already wearing a whole set. */
export const wearing = (eq: Record<Slot, string>, s: CosSet) => setSlots(s).every((sl) => eq[sl] === s.items[sl]);

export const SET_DISCOUNT = 0.25;

/** Whether an item can be bought, is owned, or what it is waiting on. */
export function cosState(d: SaveData, c: Cosmetic): 'owned' | 'buy' | 'locked' {
  if (c.cost === 0 && !c.prestige) return 'owned';
  if (d.owned.includes(c.id)) return 'owned';
  if (c.prestige) return 'locked';
  return reqMet(d, c.req) ? 'buy' : 'locked';
}

export function buyCosmetic(d: SaveData, id: string) {
  const c = cosmetic(id);
  if (!c || cosState(d, c) !== 'buy' || d.credits < c.cost) return false;
  d.credits -= c.cost;
  d.owned.push(id);
  return true;
}

/** Unowned items in a set, and the set price for them (a quarter off). */
export function setQuote(d: SaveData, s: CosSet) {
  const missing = setSlots(s).map((sl) => cosmetic(s.items[sl]!)!).filter((c) => cosState(d, c) !== 'owned');
  const locked = missing.filter((c) => cosState(d, c) === 'locked');
  const cost = Math.round(missing.reduce((a, c) => a + c.cost, 0) * (1 - SET_DISCOUNT));
  return { missing, locked, cost, open: !s.prestige && reqMet(d, s.req) && locked.length === 0 };
}

export function buySet(d: SaveData, id: string) {
  const s = SETS.find((x) => x.id === id);
  if (!s) return false;
  const q = setQuote(d, s);
  if (!q.missing.length || !q.open || d.credits < q.cost) return false;
  d.credits -= q.cost;
  for (const c of q.missing) d.owned.push(c.id);
  return true;
}

export function equip(d: SaveData, id: string) {
  const c = cosmetic(id);
  if (!c || cosState(d, c) !== 'owned') return false;
  d.eq[c.slot] = id;
  return true;
}

export function equipSet(d: SaveData, id: string) {
  const s = SETS.find((x) => x.id === id);
  if (!s || setQuote(d, s).missing.length) return false;
  d.eq = { ...d.eq, ...s.items };
  return true;
}

export const collected = (d: SaveData) => COSMETICS.filter((c) => cosState(d, c) === 'owned').length;

/** The colours and patterns the sprayer is painted with. */
export type Look = Record<Slot, Cosmetic>;
export const lookOf = (eq: Record<Slot, string>): Look =>
  Object.fromEntries(SLOTS.map((s) => [s, cosmetic(eq[s]) ?? cosmetic(STOCK_LOOK[s])!])) as Look;

// ================================================================ challenges

export interface Challenge {
  id: string;
  name: string;
  brief: string;
  mult: number;
  req: Req;
  /** water allowance as a fraction of par: the supply valve shuts at this */
  ration?: number;
  /** spray pattern that cannot be selected */
  lockout?: number;
  pass: (r: Report, sc: Score, s: Shift) => boolean;
}
const CLEAN = 2;
export const CHALLENGES: Challenge[] = [
  { id: 'ration', name: 'RATIONED', brief: 'Water main is being worked on. The supply shuts off at 75% of par. Pass at CLEAN.', mult: 1.25, req: { cleared: 2 }, ration: 0.75, pass: (_r, sc) => sc.grade >= CLEAN },
  { id: 'bell', name: 'CLOSING BELL', brief: 'Ride is waiting. Pass at CLEAN by 8:52.', mult: 1.2, req: { cleared: 3 }, pass: (r, sc) => sc.grade >= CLEAN && r.minutes <= 12 },
  { id: 'seized', name: 'FAN SEIZED', brief: 'The FLAT insert cracked. JET, SHOWER and MIST only. Pass at CLEAN.', mult: 1.15, req: { cleared: 4 }, lockout: 1, pass: (_r, sc) => sc.grade >= CLEAN },
  { id: 'glove', name: 'WHITE GLOVE', brief: 'Every zone 97% or better, hidden spots included.', mult: 1.2, req: { cleared: 5 }, pass: (r, sc) => sc.grade >= CLEAN && r.zones.slice(1, 7).every((v) => v >= 97) },
  { id: 'manager', name: 'DISTRICT MANAGER', brief: 'The DM is in the shop. SHOP-CLEAN or nothing.', mult: 1.2, req: { cleared: 6 }, pass: (_r, sc) => sc.grade >= 3 },
  { id: 'lean', name: 'LEAN SHIFT', brief: 'Pass at CLEAN on par water or less, done by 8:56.', mult: 1.25, req: { cleared: 8 }, pass: (r, sc, s) => sc.grade >= CLEAN && r.gallons <= s.parGal && r.minutes <= 16 },
];
export const challenge = (id: string | null | undefined) => CHALLENGES.find((c) => c.id === id) ?? null;
/** A challenge is open on a shift once the campaign is far enough along and that shift has been passed. */
export const challengeOpen = (d: SaveData, c: Challenge, shiftId: number) => reqMet(d, c.req) && isCleared(d, shiftId);

// ================================================================ milestones

export interface Milestone { id: string; name: string; desc: string; cr: number; test: (d: SaveData) => boolean }
const allChallengesOnce = (d: SaveData) => CHALLENGES.every((c) => SHIFTS.some((s) => d.rec[s.id]?.ch.includes(c.id)));
export const MILESTONES: Milestone[] = [
  { id: 'first', name: 'FIRST SHIFT', desc: 'Pass shift 1 at CLEAN', cr: 50, test: (d) => isCleared(d, 1) },
  { id: 'half', name: 'HALFWAY', desc: 'Pass shift 4', cr: 150, test: (d) => isCleared(d, 4) },
  { id: 'closing', name: 'CLOSING DAY', desc: 'Pass shift 8', cr: 300, test: (d) => isCleared(d, 8) },
  { id: 'gold3', name: 'GOLD STANDARD', desc: 'Gold on three shifts', cr: 150, test: (d) => tierCount(d, 3) >= 3 },
  { id: 'perfect', name: 'PERFECT', desc: 'A PERFECT shift', cr: 150, test: (d) => tierCount(d, 4) >= 1 },
  { id: 'streak', name: 'HOT HAND', desc: 'Five silver-or-better shifts in a row', cr: 120, test: (d) => d.career.bestStreak >= 5 },
  { id: 'decorated', name: 'DECORATED', desc: 'Eight mastery medals', cr: 150, test: (d) => medalCount(d) >= 8 },
  { id: 'career', name: 'TEN THOUSAND', desc: '10,000 career score', cr: 200, test: (d) => careerScore(d) >= 10000 },
  { id: 'allgold', name: 'ALL GOLD', desc: 'Gold on every shift', cr: 400, test: (d) => tierCount(d, 3) >= SHIFTS.length },
  { id: 'oncall', name: 'ON CALL', desc: 'Beat every challenge once', cr: 250, test: allChallengesOnce },
  { id: 'fullrack', name: 'FULL RACK', desc: 'Every mastery medal on every shift', cr: 500, test: (d) => medalCount(d) >= MEDALS.length * SHIFTS.length },
  { id: 'spotless', name: 'SPOTLESS SEASON', desc: 'PERFECT on every shift', cr: 600, test: (d) => tierCount(d, 4) >= SHIFTS.length },
];

/** Award any milestones newly reached: credits plus the prestige items they carry. */
export function checkMilestones(d: SaveData) {
  const got: Milestone[] = [];
  for (const m of MILESTONES) {
    if (d.career.milestones.includes(m.id) || !m.test(d)) continue;
    d.career.milestones.push(m.id);
    d.credits += m.cr; d.earned += m.cr;
    got.push(m);
  }
  const items: Cosmetic[] = [];
  for (const c of COSMETICS)
    if (c.prestige && !d.owned.includes(c.id) && reqMet(d, c.req)) { d.owned.push(c.id); items.push(c); }
  return { got, items };
}

// ================================================================== settling

export const STAR_PAY = [0, 15, 20, 30, 60]; // first time reaching bronze, silver, gold, perfect
export const MEDAL_PAY = 30;
/** a record pays one credit per this many points of improvement */
export const RECORD_DIV = 12;
export const CHALLENGE_PAY = 50;

export interface CreditLine { label: string; cr: number }
export interface Outcome {
  score: Score;
  tier: number;
  prevTier: number;
  prevBest: number;
  record: boolean;
  firstClear: boolean;
  medals: string[]; // newly earned
  challenge: { c: Challenge; passed: boolean; first: boolean } | null;
  credits: CreditLine[];
  creditTotal: number;
  milestones: Milestone[];
  items: Cosmetic[];
  streak: number;
}

const emptyRec = (): ShiftRec => ({ score: 0, top: 0, tier: 0, medals: [], ch: [], plays: 0, perfects: 0 });

/**
 * Bank a finished shift: grade record, personal bests, medals, challenge,
 * streak, Shop Credits and milestones. Credits pay for good work and for
 * improvement; replaying the same result only earns the small shift wage.
 */
export function settle(d: SaveData, shiftIdx: number, r: Report, challengeId: string | null = null): Outcome {
  const s = SHIFTS[shiftIdx];
  const ch = challenge(challengeId);
  const pre = scoreShift(r, s);
  const passed = !!ch && !r.tripped && ch.pass(r, pre, s);
  const score = passed ? scoreShift(r, s, ch!.mult) : pre;
  const firstClear = !isCleared(d, s.id) && score.grade >= UNLOCK_GRADE;
  const rec = d.rec[s.id] ?? (d.rec[s.id] = emptyRec());
  const prevBest = rec.score, prevTier = rec.tier;
  const tier = tierFor(score, s);
  const lines: CreditLine[] = [];
  const pay = (label: string, cr: number) => { if (cr > 0) lines.push({ label, cr }); };

  d.career.plays++;
  rec.plays++;
  if (!r.tripped) {
    recordBest(d, s.id, { g: score.grade, gal: r.gallons, min: r.minutes });
    d.seenHelp = true;
  }
  if (score.grade >= UNLOCK_GRADE) pay('SHIFT PAY', 10 + 5 * Math.min(3, tier));
  const record = score.total > prevBest;
  if (record) {
    if (score.grade >= UNLOCK_GRADE) pay(prevBest ? 'NEW RECORD' : 'FIRST SCORE', Math.ceil((score.total - prevBest) / RECORD_DIV));
    rec.score = score.total;
  }
  rec.top = Math.max(rec.top, score.shift);
  if (tier > prevTier) {
    let cr = 0;
    for (let t = prevTier + 1; t <= tier; t++) cr += STAR_PAY[t];
    pay(tier === 4 ? 'PERFECT TIER' : `${['', 'BRONZE', 'SILVER', 'GOLD'][tier]} TARGET`, cr);
    rec.tier = tier;
  }
  if (score.grade >= 4) { rec.perfects++; d.career.perfects++; }
  const medals: string[] = [];
  for (const m of MEDALS)
    if (!r.tripped && !rec.medals.includes(m.id) && m.test(r, score, s)) { rec.medals.push(m.id); medals.push(m.id); pay(m.name, MEDAL_PAY); }
  let chOut: Outcome['challenge'] = null;
  if (ch) {
    const first = passed && !rec.ch.includes(ch.id);
    if (first) { rec.ch.push(ch.id); pay(ch.name, CHALLENGE_PAY); }
    chOut = { c: ch, passed, first };
  }
  // a run of silver-or-better shifts
  d.career.streak = tier >= 2 ? d.career.streak + 1 : 0;
  d.career.bestStreak = Math.max(d.career.bestStreak, d.career.streak);

  const creditTotal = lines.reduce((a, l) => a + l.cr, 0);
  d.credits += creditTotal; d.earned += creditTotal;
  const m = checkMilestones(d);
  for (const x of m.got) lines.push({ label: x.name, cr: x.cr });
  return {
    score, tier, prevTier, prevBest, record, firstClear, medals, challenge: chOut,
    credits: lines, creditTotal: lines.reduce((a, l) => a + l.cr, 0), milestones: m.got, items: m.items, streak: d.career.streak,
  };
}
