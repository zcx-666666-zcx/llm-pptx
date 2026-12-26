import { loadImage } from '@napi-rs/canvas';
import { readFile } from 'node:fs/promises';
import { stage, loop, TAU, fill, gradient, clamp, fract, smooth, lerp, line, halo, dot, packet, pulse, still } from '../../src/story/canvas.js';
import { sky, planet, sunrise, constellation, orbit, orbitTrack, amber, ice } from './planet.js';

const ink = '#061120', paper = '#F2F5F6';
const { sin, cos, PI, abs, sqrt } = Math;
const asset = async (files, id) => loadImage(await readFile(files[id].file));
const ramp = (ctx, x1, y1, x2, y2, stops) => fill(ctx, gradient(ctx, [x1, y1, x2, y2], stops));

function satellite(c, [x, y], angle, size, lit) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(size, size);
  if (lit) halo(c, [0, 0], 56, amber, 0.32);
  line(c, [[-14, 0], [14, 0]], '#C5D8EA', 3);
  for (const sign of [-1, 1]) {
    c.save();
    c.scale(sign, 1);
    fill(c, gradient(c, [11, -7, 43, 7], [[0, '#9DBAD7'], [0.18, '#355C8A'], [1, '#132A51']]), 11, -8, 33, 16);
    c.strokeStyle = '#B5D5F1';
    c.lineWidth = 0.75;
    c.strokeRect(11, -8, 33, 16);
    for (let n = 1; n < 6; n++) line(c, [[11 + 5.5 * n, -8], [11 + 5.5 * n, 8]], '#BAD1F388', 0.68);
    line(c, [[11, 0], [44, 0]], '#D5ECFF88', 0.8);
    c.restore();
  }
  fill(c, '#A6B6C8', -8, -7, 16, 14);
  fill(c, lit ? '#FFE5B9' : '#EBF7FF', -8, -7, 16, 7);
  fill(c, '#466384', -7, 4, 14, 5);
  dot(c, [0, 8], 2.8, lit ? amber : ice);
  halo(c, [0, 8], lit ? 28 : 11, lit ? amber : ice);
  c.restore();
}

function front(ctx, planetView) {
  sky(ctx, 'orbital-dawn');
  const earth = { x: 1090, y: 555, r: 487, lat: 24, lon: 111, roll: 0.32, sun: [-0.65, 0.75, -0.64] };
  planet(ctx, planetView, earth);
  const tracks = [[-0.56, -1.12, 1.48], [0.59, -1.22, 1.39], [-0.45, 1.41, 1.11], [0.9, 1.13, 1.16], [0.06, -1.1, 1.4]]
    .map(([angle, tilt, radius]) => orbit(earth, radius * earth.r, angle, tilt));
  tracks.forEach((o, i) => orbitTrack(ctx, o, i === 0 ? '#FFB264B0' : '#75CEF066', i === 0 ? 1.25 : 0.8));
  return loop(ctx.canvas, (c, t) => {
    sunrise(c, earth, 3.97, 0.87 + 0.19 * sin(TAU * t));
    constellation(c, tracks, t + 0.22);
    ramp(c, 340, 0, 625, 0, [[0, '#03081273'], [1, '#03081200']]);
  });
}

function altitude(ctx, maps) {
  sky(ctx, 'altitude');
  const earth = { x: 740, y: 1890, r: 1440, lat: -18, lon: 89, roll: 0.14, sun: [-0.33, 0.97, -0.26] };
  planet(ctx, maps, earth);
  const r = earth.r + 261;
  const pt = (offset, radius = r) => [earth.x + radius * sin(offset), earth.y - radius * cos(offset)];
  line(ctx, Array.from({ length: 121 }, (_, i) => pt((i - 60) / 120)), '#AEDEF388', 1.4);
  const base = pt(0.102, earth.r - 4);
  return loop(ctx.canvas, (c, t) => {
    for (let i = -2; i <= 2; i++) {
      const a = (i + t - 0.55) * 0.54 + 0.102;
      const sat = pt(a);
      if (sat[0] < -45 || sat[0] > 1325) continue;
      const alpha = clamp(1.2 - abs(a - 0.102) / 0.235);
      c.save();
      c.globalAlpha = alpha;
      line(c, [base, sat], '#FFD4A5DE', 1.4, [4, 6]);
      packet(c, [base, sat], fract(3 * t), amber);
      c.restore();
      satellite(c, sat, a, 0.83, true);
    }
    pulse(c, base, t * 3, amber);
    sunrise(c, earth, -1.85, 0.87 + 0.12 * cos(t * TAU));
    ramp(c, 0, 0, 685, 0, [[0, '#061120FB'], [0.59, '#061120ED'], [1, '#06112000']]);
  });
}

function handoff(ctx, maps) {
  sky(ctx, 'handoff');
  const earth = { x: 852, y: 1370, r: 863, lat: -45, lon: 119, sun: [0.5, 0.7, -1.04] };
  planet(ctx, maps, earth);
  const polar = (angle, r) => [earth.x + r * sin(angle), earth.y - r * cos(angle)];
  const sat = angle => polar(angle, 1195);
  const receiver = polar(0.036, 856);
  line(ctx, Array.from({ length: 130 }, (_, i) => sat((i - 87) / 100)), '#82D6FF7D', 1.3);
  ramp(ctx, 0, 0, 620, 0, [[0, '#061120'], [0.62, '#061120EE'], [1, '#06112000']]);
  return loop(ctx.canvas, (c, t) => {
    // A regular train crosses the fixed beam. The old and new link overlap
    // for 8% of a cycle before the former drops out.
    const gap = 0.31;
    for (let n = -2; n < 3; n++) {
      const d = n + t;
      const angle = 0.036 + gap * d;
      const p = sat(angle);
      const signal = 1 - smooth((abs(d) - 0.455) / 0.09);
      c.save();
      c.globalAlpha = smooth((p[0] - 448) / 155);
      c.save();
      c.globalAlpha *= signal;
      c.beginPath();
      c.moveTo(...p);
      c.lineTo(receiver[0] - 64, receiver[1]);
      c.lineTo(receiver[0] + 64, receiver[1]);
      c.closePath();
      c.fillStyle = gradient(c, [...p, ...receiver], [[0, '#FFB44A4A'], [1, '#FFB44A06']]);
      c.fill();
      line(c, [receiver, p], '#FFC78CCC', 1.6);
      packet(c, [receiver, p], fract(t * 4 + 0.16), amber, 0.23, 3);
      c.restore();
      satellite(c, p, angle, 1.05, signal > 0.49);
      c.restore();
    }
    pulse(c, receiver, t * 3, amber, 48);
    const shadow = [receiver[0], receiver[1] + 1];
    c.save(); c.translate(...shadow); c.scale(1, 0.29);
    for (const r of [28, 55, 83]) dot(c, [0, 0], r, '#FFCA8A77', 1.6);
    c.restore();
  });
}

function laser(ctx, maps) {
  sky(ctx, 'lasers', '#21223B');
  const earth = { x: 167, y: 526, r: 362, lon: 21, lat: 33, roll: -0.56, sun: [-0.7, 0.54, -0.98] };
  planet(ctx, maps, earth);
  const polar = (angle, r) => [earth.x + r * cos(angle), earth.y + r * sin(angle)];
  const at = a => polar(a, 462);
  const left = polar(-1.77, 342), right = polar(0.41, 342);
  line(ctx, Array.from({ length: 150 }, (_, i) => at((i - 110) / 50)), '#97D6FF66', 1);
  return loop(ctx.canvas, (c, t) => {
    const drift = sin(t * TAU) * 0.079;
    const angles = [-1.56, -0.71, 0.134].map(a => a + drift);
    const route = [left, ...angles.map(at), right];
    for (let i = 0; i < route.length - 1; i++) {
      const segment = route.slice(i, i + 2);
      const optical = i === 1 || i === 2;
      line(c, segment, optical ? '#FFAD5535' : '#95D6FF24', 7);
      line(c, segment, optical ? '#FFB463' : '#8DE7FF', 1.65, optical ? [] : [4, 5]);
    }
    const u = fract(2 * t + 0.32);
    for (const phase of [u, fract(u + 0.5)]) packet(c, route, phase, '#FFD288', 0.084, 3.9);
    angles.forEach(a => satellite(c, at(a), a + PI / 2, 0.89, true));
    pulse(c, left, t * 2, ice, 40);
    pulse(c, right, t * 2 + 0.5, ice, 40);
  });
}

export async function orbitalScene(id, maps, scale = 1.5) {
  const { ctx } = stage(scale);
  return { front, altitude, handoff, laser }[id](ctx, maps);
}

function sonars(c, p, t, amount, color, ratio = 1) {
  c.save();
  c.translate(...p);
  c.scale(1, ratio);
  for (let i = 0; i < 4; i++) {
    const q = fract(t + i / 4);
    c.save();
    c.globalAlpha *= (1 - q) ** 1.4;
    dot(c, [0, 0], 6 + q * amount, color, 2);
    c.restore();
  }
  c.restore();
}

async function offshore(ctx, files) {
  still(ctx, await asset(files, 'cloud'), 0, 0, 1280, 720, 0.5, 0.315);
  ramp(ctx, 0, 290, 0, 690, [[0, '#051A2700'], [0.3, '#051A2796'], [1, '#03101BBC']]);
  ramp(ctx, 0, 650, 820, 400, [[0, '#03101BE8'], [0.68, '#03101B3C'], [1, '#03101B00']]);
  const nodes = [[726, 503], [941, 503], [1155, 503]];
  return loop(ctx.canvas, (c, t) => {
    const p = fract(t * 2 + 0.06);
    line(c, nodes, '#FFFFFF80', 1.5);
    for (const [i, xy] of nodes.entries()) {
      const active = clamp(1 - abs(p - i * 0.5) * 3);
      dot(c, xy, 9, '#091A29');
      dot(c, xy, 8, active > 0.15 ? amber : '#E1F4FF', 1.7);
      dot(c, xy, 4, active > 0.15 ? amber : '#E1F4FF');
      halo(c, xy, 57, amber, active * 0.7);
    }
    packet(c, nodes, p, amber, 0.24, 3.6);
    sonars(c, nodes[2], t * 2, 83, '#B8EBFFAA');
    halo(c, [280, 336], 196, '#FFBA69', 0.15 + cos(TAU * t) * 0.12);
  });
}

async function launch(ctx, files) {
  fill(ctx, '#040507');
  // Fit the photographed launch trail; coordinates below are in the
  // 640-pixel reference frame of the licensed long exposure.
  const im = await asset(files, 'launch'), f = 720 / 465.7, left = 1280 - 640 * f;
  ctx.drawImage(im, left, 0, 640 * f, 720);
  ramp(ctx, 351, 0, 735, 0, [[0, '#040507'], [0.38, '#040507DE'], [0.68, '#0405073F'], [1, '#04050700']]);
  const path = [[184, 414], [190, 389], [198, 365], [207, 344], [219, 321], [230, 302], [243, 284],
    [258, 265], [274, 247], [293, 228], [315, 210], [339, 193], [366, 177], [399, 161],
    [439, 145], [488, 129], [540, 116], [586, 107], [616, 103]].map(([x, y]) => [left + x * f, y * f]);
  return loop(ctx.canvas, (c, t) => {
    const q = smooth((t - 0.03) / 0.88);
    c.globalAlpha = smooth(t * 12) * smooth((1 - t) * 7);
    packet(c, path, q, '#FFB154', 0.104, 3.6);
    halo(c, path[0], 95, '#FF9D24', 0.45 * (1 - smooth(t * 2)));
  });
}

function phased(ctx) {
  fill(ctx, paper);
  // Delay the wavefront of each emitter by a phase proportional to its
  // position. The bright direction follows the steering angle.
  for (let j = 0; j < 13; j++) {
    const x = 700 + j * 36;
    fill(ctx, '#1A3448', x - 10, 589, 20, 9);
  }
  line(ctx, [[671, 609], [1161, 609]], '#53718B', 1.3);
  return loop(ctx.canvas, (c, t) => {
    const angle = 0.73 * sin(t * TAU - 0.22);
    const direction = [sin(angle), -cos(angle)];
    c.save();
    c.beginPath();
    c.rect(604, 311, 666, 280);
    c.clip();
    const g = gradient(c, [0, 312, 0, 587], [[0, '#006B9700'], [1, '#0B658774']]);
    for (let j = -6; j <= 6; j++) {
      const phase = j * 36 * direction[0];
      for (let k = 0; k < 7; k++) {
        const r = 55 * (k + fract(3 * t - phase / 55));
        c.beginPath(); c.arc(916 + j * 36, 589, r, PI, TAU);
        c.lineWidth = 0.84; c.strokeStyle = g; c.stroke();
      }
    }
    c.translate(916, 589); c.rotate(angle);
    c.beginPath(); c.moveTo(-86, 0); c.lineTo(-11, -255); c.lineTo(11, -255); c.lineTo(86, 0); c.closePath();
    c.fillStyle = gradient(c, [0, 0, 0, -266], [[0, '#FF953B23'], [0.7, '#F987215E'], [1, '#F9872100']]); c.fill();
    line(c, [[0, 0], [0, -240]], '#DD5E10', 2.3);
    for (let h = 0; h < 3; h++) {
      const offset = -235 * fract(t * 2 + h / 3);
      line(c, [[-23, offset], [23, offset]], '#DF660B', 3);
    }
    c.restore();
  });
}

async function gateway(ctx, files) {
  still(ctx, await asset(files, 'city'), 0, 0, 1280, 720, 0.5, 0.46);
  ramp(ctx, 70, 410, 1020, 360, [[0, '#030D1CF7'], [0.38, '#030D1CE8'], [0.57, '#030D1C91'], [1, '#030D1C04']]);
  const hub = [815, 365];
  const legs = [[1048, 100], [1168, 269], [1206, 503], [966, 600], [624, 555], [596, 190]]
    .map(([x, y]) => [hub, [hub[0] + (x - hub[0]) * 0.24, y * 0.45 + hub[1] * 0.55],
      [x * 0.8 + hub[0] * 0.2, y * 0.65 + hub[1] * 0.35], [x, y]]);
  for (const leg of legs) line(ctx, leg, '#B8F0FF6B', 1.25);
  return loop(ctx.canvas, (c, t) => {
    const r = fract(t * 2);
    for (const [i, leg] of legs.entries()) {
      const u = fract(r + i / legs.length);
      c.save();
      c.globalAlpha *= 0.48 + 0.52 * sin(PI * u);
      packet(c, leg, u, i % 2 === 0 ? ice : amber, 0.34, 2.3);
      pulse(c, leg.at(-1), u, i % 2 === 0 ? ice : amber);
      c.restore();
    }
    pulse(c, hub, r, amber, 100);
    sonars(c, hub, t, 222, '#FFBC7944', 0.64);
  });
}

function propagation(ctx) {
  fill(ctx, paper);
  const a = [665, 488], b = [914, 147], d = [1163, 488];
  const arc = Array.from({ length: 100 }, (_, i) => [575 + i * 7.4, 473 + (575 + i * 7.4 - 914) ** 2 * 0.000242]);
  line(ctx, arc, '#41677F', 1.8);
  for (let j = 0; j < 36; j++) {
    const y = j * 5;
    line(ctx, arc.map(p => [p[0], p[1] + y + 7]), '#749BAD' + Math.round(77 * (1 - j / 36)).toString(16).padStart(2, '0'), 0.9);
  }
  line(ctx, [a, b, d], '#30546F89', 1.8, [6, 6]);
  satellite(ctx, b, 0, 1.14, false);
  for (const p of [a, d]) {
    dot(ctx, p, 10, '#EFF6F9'); dot(ctx, p, 5, '#205174');
  }
  return loop(ctx.canvas, (c, t) => {
    const q = fract(t * 2);
    const to = q < 0.5 ? [lerp(a[0], b[0], q * 2), lerp(a[1], b[1], q * 2)] :
      [lerp(b[0], d[0], (q - 0.5) * 2), lerp(b[1], d[1], (q - 0.5) * 2)];
    c.save();
    c.globalAlpha = 1 - smooth((q - 0.86) / 0.14);
    line(c, q < 0.5 ? [a, to] : [a, b, to], '#E56622', 3.3);
    dot(c, to, 8.5, '#E56622');
    dot(c, to, 4, '#FFEEAA');
    c.restore();
    sonars(c, q < 0.5 ? a : d, q * 2, 45, '#11688D65', 0.35);
  });
}

function fleet(ctx) {
  fill(ctx, '#F2F5F6');
  // One mark per ship in the illustrative lower bound. The copy and notes
  // explicitly qualify the fleet size and date.
  const marks = Array.from({ length: 90 }, (_, i) => [86 + (i % 18) * 25, 491 + Math.floor(i / 18) * 22]);
  for (const p of marks) dot(ctx, p, 3.45, '#9DB6C6');
  return loop(ctx.canvas, (c, t) => {
    for (const [i, p] of marks.entries()) {
      const v = fract(t - (i % 18) / 22 - Math.floor(i / 18) / 36);
      const accent = Math.exp(-((v - 0.26) ** 2) / 0.0022);
      dot(c, p, 3.5 + 2 * accent, accent > 0.48 ? '#EF742A' : '#164A66');
    }
  });
}

async function blocked(ctx, files) {
  const im = await asset(files, 'sea');
  still(ctx, im, 0, 0, 1280, 720, 0.5, 0.12);
  fill(ctx, '#0A253D50');
  ramp(ctx, 0, 0, 865, 0, [[0, '#051220F9'], [0.56, '#081C2DE8'], [1, '#081C2D22']]);
  ramp(ctx, 0, 445, 0, 720, [[0, '#07162400'], [1, '#061120C9']]);
  const base = [846, 516], mast = 990;
  fill(ctx, '#061323', 653, 543, 627, 22);
  fill(ctx, '#061323', 842, 517, 8, 34);
  line(ctx, [[815, 510], [875, 519]], '#071421', 10);
  line(ctx, [[815, 506], [875, 515]], '#D4DFE6', 2.2);
  const y = x => 112 + 0.00052 * (x - 953) ** 2;
  line(ctx, Array.from({ length: 101 }, (_, i) => [580 + i * 7, y(580 + i * 7)]), '#F4FBFFA0', 1.1);
  return loop(ctx.canvas, (c, t) => {
    for (let n = -1; n <= 1; n++) {
      const x = 571 + (t + n) * 765;
      if (x < 520 || x > 1346) continue;
      const py = y(x), p = [x, py];
      const hit = x > mast && base[1] + (py - base[1]) * (mast - base[0]) / (x - base[0]) > 222;
      const stop = hit ? [mast, base[1] + (py - base[1]) * (mast - base[0]) / (x - base[0])] : p;
      c.save();
      c.globalAlpha = smooth((x - 550) / 148) * smooth((1340 - x) / 142);
      line(c, [base, stop], hit ? '#FF604D' : '#FFF4BB', 2.8);
      if (hit) line(c, [stop, p], '#FFC0AF', 2.2, [5, 9]);
      packet(c, [base, stop], fract(t * 5), hit ? '#FF6744' : '#FFCA77', 0.26);
      satellite(c, p, 0.00096 * (x - 953), 0.87, false);
      if (hit) halo(c, stop, 43, '#FF4725');
      c.restore();
    }
    for (const dx of [-25, 25]) line(c, [[mast + dx, 543], [mast + dx / 3, 222]], '#05111E', 8);
    for (let i = 0; i < 7; i++) {
      const flip = i % 2 ? -1 : 1;
      line(c, [[mast - flip * (25 - i * 2.3), 543 - 45 * i], [mast + flip * (23 - i * 2.3), 498 - 45 * i]], '#061323', 4);
    }
    line(c, [[mast - 45, 259], [mast + 45, 259]], '#061323', 8);
    line(c, [[mast, 275], [mast, 176]], '#061323', 4);
    line(c, [[mast - 25, 205], [mast + 25, 205]], '#061323', 5);
    dot(c, [mast, 176], 3.2, '#FF6047');
    halo(c, [mast, 176], 21, '#FF4930', 0.2 + 0.75 * sin(t * TAU * 2) ** 8);
  });
}

async function arrival(ctx, files) {
  still(ctx, await asset(files, 'globe'), 0, 0, 1280, 720);
  ramp(ctx, 0, 0, 1280, 0, [[0, '#030812EC'], [0.48, '#0209147C'], [1, '#03081211']]);
  ramp(ctx, 0, 80, 0, 650, [[0, '#030812A8'], [0.35, '#03081211'], [1, '#020A1694']]);
  const start = [640, 606], end = [1056, 385];
  const route = Array.from({ length: 121 }, (_, i) => {
    const u = i / 120;
    return [lerp(start[0], end[0], u), lerp(start[1], end[1], u) - 160 * sin(u * PI)];
  });
  line(ctx, route, '#FFC37B94', 1.3);
  return loop(ctx.canvas, (c, t) => {
    const u = fract(t + 0.07);
    pulse(c, start, u * 2, ice, 35);
    packet(c, route, smooth(u / 0.74) * 1.21, amber, 0.19, 3.4);
    const arrival = sin(PI * clamp((u - 0.48) / 0.48)) ** 2;
    pulse(c, end, u * 3, amber, 32 + arrival * 47);
    halo(c, end, 134, '#FFAD4B', arrival * 0.6);
    sonars(c, end, u, 183, '#FFBF803F', 0.53);
  });
}

export async function makeScene(id, maps, files, scale = 1.5) {
  if (['front', 'handoff', 'laser', 'altitude'].includes(id)) return orbitalScene(id, maps, scale);
  const paint = { launch, offshore, phased, gateway, propagation, fleet, blocked, arrival }[id];
  if (!paint) throw Error('未知星链场景 ' + id);
  return paint(stage(scale).ctx, files);
}
