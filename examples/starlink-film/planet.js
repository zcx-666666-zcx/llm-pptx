import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readFile } from 'node:fs/promises';
import { TAU, clamp, fract, fill, halo, dot, line, gradient, randomSequence } from '../../src/story/canvas.js';

const { sqrt, sin, cos, pow, atan2, asin, exp, max, min, round } = Math;
export const amber = '#FFAF56', ice = '#8BEBFF';
async function pixels(file, width, height) {
  const img = await loadImage(await readFile(file));
  const c = createCanvas(width, height), ctx = c.getContext('2d');
  // NASA's 5760 x 3240 Black Marble includes a 360-pixel credit strip below the 2:1 equirectangular map.
  ctx.drawImage(img, 0, 0, img.width, img.width / 2, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height).data;
}
export async function loadMaps(assets) {
  const day = await pixels(assets.day.file, 4096, 2048);
  const night = await pixels(assets.night.file, 4096, 2048);
  const clouds = await pixels(assets.clouds.file, 2048, 1024);
  return { day, night, clouds };
}

export function sky(ctx, seed, color = '#102B4B') {
  const random = randomSequence(seed);
  fill(ctx, gradient(ctx, [913, 425, 0, 913, 425, 945], [[0, color], [0.6, '#061221'], [1, '#030812']]));
  for (let i = 0; i < 1370; i++) {
    const x = random() * 1280, y = random() * 720, energy = random() ** 5;
    ctx.globalAlpha = 0.07 + 0.62 * energy;
    dot(ctx, [x, y], 0.28 + 0.83 * energy, random() < 0.18 ? '#FFDCBF' : '#CCE7FF');
    if (energy > 0.93) halo(ctx, [x, y], 5, '#BBDDFF', 0.32);
  }
  ctx.globalAlpha = 1;
}

// Orthographic view. Sample the surface in geographic coordinates using
// the same projected radius and horizon as the 3D orbit and link renderer.
export function planet(ctx, maps, options) {
  const { x, y, r, lon = 103, lat = 26, roll = 0, sun = [-0.87, 0.3, -0.24], exposure = 1 } = options;
  const scale = ctx.canvas.width / 1280;
  const { width, height } = ctx.canvas;
  const pixels = ctx.getImageData(0, 0, width, height), a = pixels.data;
  const sl = sin(lat * TAU / 360), cl = cos(lat * TAU / 360);
  const sr = sin(roll), cr = cos(roll);
  const [lx, ly, lz] = sun.map(v => v / Math.hypot(...sun));
  const { day, night, clouds } = maps;
  const seed = randomSequence('atmospheric-grain');
  for (let j = 0, k = 0; j < height; j++) {
    const b = (y - (j + 0.5) / scale) / r;
    for (let i = 0; i < width; i++, k += 4) {
      const u = ((i + 0.5) / scale - x) / r;
      const d = sqrt(u * u + b * b);
      const limb = (d - 1) * min(r, 780);
      if (limb > 160) continue;
      const lit = u * lx + b * ly;
      const haze = 0.12 + 0.87 * clamp(lit * 0.66 + 0.52);
      if (d >= 1) {
        const air = (exp(-limb * 0.22) + 0.26 * exp(-limb * 0.04) + 0.075 * exp(-limb * 0.021)) * haze;
        a[k] += 94 * air;
        a[k + 1] += 177 * air;
        a[k + 2] += 255 * air;
        continue;
      }
      const z = sqrt(1 - d * d);
      const ex = u * cr + b * sr, ey = b * cr - u * sr;
      const lng = fract(lon / 360 + 0.5 + atan2(ex, z * cl - ey * sl) / TAU);
      const v = clamp(0.5 - asin(ey * cl + z * sl) / Math.PI);
      const col = (lng * 4096) | 0, row = min(2047, (v * 2048) | 0);
      const o = (row * 4096 + col) * 4;
      const c = ((row >> 1) * 2048 + (col >> 1)) * 4;
      const cloud = (clouds[c] / 255) ** 1.28;
      const sunAngle = lit + lz * z;
      const diffuse = pow(clamp(sunAngle * 1.2 + 0.04), 0.72) * exposure;
      const rim = (1 - z) ** 3.6 * haze;
      const air = rim * 1.2 + 0.55 * exp(limb * 0.36);
      const ocean = day[o + 2] > day[o] * 1.26;
      const albedo = (day[o] * 0.45 + day[o + 1] * 0.4 + day[o + 2] * 0.15);
      const dark = clamp(0.54 - 3.1 * sunAngle);
      const sparkle = ocean ? pow(clamp(2 * sunAngle * z - lz), 32) * 94 : 0;
      const street = max(0, night[o] - 0.85 * night[o + 2]);
      const light = min(1, (street / 86) ** 0.77) * dark * (1 - cloud * 0.6);
      const dim = 0.58 + 0.42 * z;
      const noise = (seed() - 0.5) * (3.7 + 3 * diffuse);
      const ground = albedo * (ocean ? 0.4 : 0.73);
      const white = cloud * (ocean ? 185 : 168);
      const r0 = 1.2 + ground * 0.047 + 9 * cloud + diffuse * (4 + ground * 0.74 + white) + sparkle;
      const g0 = 6 + ground * 0.082 + 15 * cloud + diffuse * (35 + ground * 0.93 + white) + sparkle;
      const b0 = 14 + ground * 0.14 + 27 * cloud + diffuse * (70 + ground * 1.02 + white) + sparkle;
      const edge = clamp((-limb + 0.35) * scale);
      a[k] = round(r0 * dim + light * 319 + air * 60 + noise + (1 - edge) * 28);
      a[k + 1] = round(g0 * dim + pow(light, 1.18) * 198 + air * 150 + noise + (1 - edge) * 65);
      a[k + 2] = round(b0 * dim + pow(light, 1.58) * 96 + air * 235 + noise + (1 - edge) * 83);
    }
  }
  ctx.putImageData(pixels, 0, 0);
}

export function sunrise(ctx, world, angle, strength = 1) {
  const p = [world.x + world.r * cos(angle), world.y + world.r * sin(angle)];
  halo(ctx, p, 245, '#FF8030', 0.31 * strength);
  halo(ctx, p, 107, '#FFA341', 0.67 * strength);
  halo(ctx, p, 27, '#FFE1A3', strength);
  ctx.save();
  ctx.translate(...p);
  ctx.rotate(angle + Math.PI / 2);
  ctx.scale(1, 0.06);
  halo(ctx, [0, 0], 158, '#FFAE65', 0.87 * strength);
  ctx.restore();
}

// A circle in a tilted orbital plane. The z test hides the far side
// behind Earth while keeping both arcs outside the visible limb.
export function orbit(world, radius, angle, tilt) {
  return phase => {
    const a = TAU * phase;
    const u = radius * cos(a), v = radius * sin(a) * cos(tilt), z = radius * sin(a) * sin(tilt);
    const x = u * cos(angle) - v * sin(angle), y = u * sin(angle) + v * cos(angle);
    return { p: [world.x + x, world.y + y], visible: z >= 0 || x * x + y * y > world.r ** 2, z };
  };
}

export function orbitTrack(ctx, track, color, width) {
  let path = [];
  for (let i = 0; i <= 520; i++) {
    const { p, visible } = track(i / 520);
    if (visible) path.push(p);
    else if (path.length) { line(ctx, path, color, width); path = []; }
  }
  line(ctx, path, color, width);
}

export function constellation(ctx, tracks, t) {
  for (const [i, track] of tracks.entries()) {
    const n = i === 0 ? 9 : 17;
    for (let j = 0; j < n; j++) {
      const phase = (j + t + i * 0.22) / n;
      const { p, visible, z } = track(phase);
      if (!visible || p[0] < -30 || p[1] < -30 || p[0] > 1310 || p[1] > 750) continue;
      const color = i === 0 ? amber : ice;
      const size = (i === 0 ? 3.6 : 1.75) * (z < 0 ? 0.58 : 1);
      ctx.save();
      ctx.globalAlpha = i === 0 ? 1 : 0.7;
      halo(ctx, p, size * 6, color, 0.68);
      dot(ctx, p, size, '#F7FEFF');
      const trail = track(phase - 0.005);
      if (trail.visible) line(ctx, [trail.p, p], gradient(ctx, [...trail.p, ...p], [[0, color + '00'], [1, color]]), size * 0.67);
      ctx.restore();
    }
  }
}
