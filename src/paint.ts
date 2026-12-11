/** Shared paint helpers for the procedurally drawn sprayer and its flair. */
import type { Finish } from './progress';

type Ctx = CanvasRenderingContext2D;
export type Stops = [number, string][];

export const lin = (g: Ctx, x0: number, y0: number, x1: number, y1: number, stops: Stops) => {
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
};
export const rad = (g: Ctx, x: number, y: number, r0: number, r1: number, stops: Stops, fx = x, fy = y) => {
  const gr = g.createRadialGradient(fx, fy, r0, x, y, r1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
};
export const rgb = (hex: string) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const css = (c: number[]) => `rgb(${c.map((v) => Math.round(Math.max(0, Math.min(255, v)))).join(',')})`;
/** k < 1 darkens toward black; k > 1 lifts toward white by k - 1. */
export const tone = (hex: string, k: number) => { const c = rgb(hex); return css(k <= 1 ? c.map((v) => v * k) : c.map((v) => v + (255 - v) * (k - 1))); };
const SHAPES: Record<Finish, [number, number][]> = {
  satin: [[0, 0.38], [0.16, 0.76], [0.36, 1.35], [0.5, 1], [0.78, 0.64], [1, 0.3]],
  matte: [[0, 0.5], [0.22, 0.82], [0.42, 1.1], [0.58, 0.95], [0.82, 0.7], [1, 0.45]],
  metal: [[0, 0.32], [0.12, 0.78], [0.27, 1.55], [0.34, 1.05], [0.5, 1.22], [0.64, 0.72], [0.8, 1.3], [1, 0.3]],
  chrome: [[0, 0.12], [0.09, 1.9], [0.2, 0.36], [0.36, 1.75], [0.48, 0.22], [0.55, 1.45], [0.72, 1], [0.88, 0.38], [1, 0.1]],
};
/** Cylinder lighting for a colour and finish. */
export const lit = (hex: string, f: Finish = 'satin'): Stops => SHAPES[f].map(([o, k]) => [o, tone(hex, k)]);

/** Seeded noise, so a pattern paints the same way every time. */
export function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}
