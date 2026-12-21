// The hours of the drawn world: afternoon, dusk and night. One grade is a flat list of numbers, so
// going from one hour to another is a blend of two lists and can be turned round half way.
//
// Afternoon is the drawing as it always was. Its grade has `amount` 0, and the shaders skip the
// whole step then, so the afternoon picture is the same picture, byte for byte.
import type { Hour } from '../types';
import type { SkyColorsRGB } from './sky';

export const HOURS: readonly Hour[] = ['day', 'dusk', 'night'];

/** Seconds one hour takes to turn into the next. A cut with reduced motion. */
export const HOUR_SECONDS = 3.2;

/** Where each number sits in a grade. */
export const G = {
  amount: 0,
  tint: 1, // r g b, multiplies the drawn colour
  lift: 4, // r g b, added after
  sat: 7,
  glow: 8, // how far lit windows and lamps stand out
  stars: 9,
  lamp: 10, // the pool of light round the visitor
  sun: 11, // x y z, toward whatever lights the world
  skyAmount: 14, // top, mid, horizon, haze: how far each stop leans to the colour below
  sky: 18, // four colours, r g b each
  size: 30,
} as const;

const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

function grade(o: {
  amount: number;
  tint: number[];
  lift: number[];
  sat: number;
  glow: number;
  stars: number;
  lamp: number;
  sun: number[];
  lean: number[];
  sky: string[];
}): Float64Array {
  return Float64Array.from([o.amount, ...o.tint, ...o.lift, o.sat, o.glow, o.stars, o.lamp, ...o.sun, ...o.lean, ...o.sky.flatMap(rgb)]);
}

// Each district keeps its own sky at every hour: the stops lean toward these, they are not replaced.
const DUSK_SKY = ['#3a2c78', '#b9527c', '#ffae63', '#d8868a'];
const NIGHT_SKY = ['#0a0c2c', '#1a1e56', '#4d3f8c', '#25265e'];

export function gradeOf(hour: Hour, daySun: readonly number[]): Float64Array {
  if (hour === 'dusk')
    return grade({
      amount: 1, tint: [1.0, 0.8, 0.79], lift: [0.015, 0, 0.035], sat: 0.96, glow: 0.8, stars: 0.12, lamp: 0,
      sun: [-0.74, 0.38, 0.56], lean: [0.62, 0.6, 0.72, 0.62], sky: DUSK_SKY,
    });
  if (hour === 'night')
    return grade({
      amount: 1, tint: [0.33, 0.39, 0.66], lift: [0.018, 0.022, 0.07], sat: 0.7, glow: 1, stars: 1, lamp: 1,
      sun: [0.46, 0.62, -0.63], lean: [0.88, 0.82, 0.72, 0.84], sky: NIGHT_SKY,
    });
  return grade({
    amount: 0, tint: [1, 1, 1], lift: [0, 0, 0], sat: 1, glow: 0, stars: 0, lamp: 0,
    sun: [...daySun], lean: [0, 0, 0, 0], sky: DUSK_SKY,
  });
}

export function blendGrade(from: Float64Array, to: Float64Array, t: number, out: Float64Array): Float64Array {
  for (let i = 0; i < G.size; i++) out[i] = from[i] + (to[i] - from[i]) * t;
  return out;
}

const STOPS = ['top', 'mid', 'horizon', 'haze'] as const;

/** Lean a district's own sky toward the hour. Writes into `out`, allocates nothing. */
export function skyAtHour(day: SkyColorsRGB, g: Float64Array, out: SkyColorsRGB): SkyColorsRGB {
  for (let k = 0; k < 4; k++) {
    const a = day[STOPS[k]];
    const o = out[STOPS[k]];
    const w = g[G.skyAmount + k];
    const s = G.sky + k * 3;
    o.r = a.r + (g[s] - a.r) * w;
    o.g = a.g + (g[s + 1] - a.g) * w;
    o.b = a.b + (g[s + 2] - a.b) * w;
  }
  return out;
}
