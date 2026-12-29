import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readFile } from 'node:fs/promises';
import {weatherLayer} from './weather.js';
import { sha256 } from './document.js';

export const TAU = Math.PI * 2;
export const clamp = x => Math.max(0, Math.min(1, x));
export const fract = x => x - Math.floor(x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = v => clamp(v) ** 2 * (3 - 2 * clamp(v));
export function randomSequence(seed) {
  let state = parseInt(sha256(seed).slice(0, 8), 16);
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
}

export function stage(scale = 1) {
  const canvas = createCanvas(Math.round(1280 * scale), Math.round(720 * scale));
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.imageSmoothingQuality = 'high';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  return { canvas, ctx };
}

export function still(ctx, image, x = 0, y = 0, w = 1280, h = 720, fx = 0.5, fy = 0.5) {
  const ratio = Math.max(w / image.width, h / image.height);
  const sw = w / ratio, sh = h / ratio;
  ctx.drawImage(image, (image.width - sw) * fx, (image.height - sh) * fy, sw, sh, x, y, w, h);
}

export function fill(ctx, color, x = 0, y = 0, w = 1280, h = 720) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

export function gradient(ctx, points, stops) {
  const g = points.length === 4 ? ctx.createLinearGradient(...points) : ctx.createRadialGradient(...points);
  for (const [t, color] of stops) g.addColorStop(t, color);
  return g;
}

export function line(ctx, points, color, width = 1, dashed = []) {
  if (points.length < 2) return;
  ctx.beginPath();
  ctx.setLineDash(dashed);
  ctx.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.setLineDash([]);
}

export function dot(ctx, [x, y], r, color, stroke = 0) {
  if (r <= 0) return;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  if (stroke) {
    ctx.strokeStyle = color;
    ctx.lineWidth = stroke;
    ctx.stroke();
  } else {
    ctx.fillStyle = color;
    ctx.fill();
  }
}

export function halo(ctx, [x, y], r, color, a = 1) {
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.globalCompositeOperation = 'lighter';
  fill(ctx, gradient(ctx, [x, y, 0, x, y, r], [[0, color], [0.18, color + '69'], [0.5, color + '1F'], [1, color + '00']]), x - r, y - r, 2 * r, 2 * r);
  ctx.restore();
}

export function pulse(ctx, p, t, color, size = 34) {
  const k = fract(t);
  ctx.save();
  ctx.globalAlpha *= (1 - k) ** 1.4;
  dot(ctx, p, 5 + size * k, color, 1.8);
  ctx.restore();
  dot(ctx, p, 5, color);
  halo(ctx, p, 18, color, 0.7);
  dot(ctx, p, 2.4, '#FFFFFF');
}

export function pointAt(points, t) {
  const f = (points.length - 1) * clamp(t), n = Math.min(Math.floor(f), points.length - 2);
  return [lerp(points[n][0], points[n + 1][0], f - n), lerp(points[n][1], points[n + 1][1], f - n)];
}

// A moving highlight with a fading tail, measured along the supplied route.
export function packet(ctx, route, t, color = '#FFB251', length = 0.18, width = 2.8) {
  if (t < 0 || t > 1 + length) return;
  const p = pointAt(route, t);
  ctx.save();
  const exit = 1 - clamp((t - 1) / length);
  const alpha = ctx.globalAlpha * exit;
  for (let j = 0; j < 16; j++) {
    const s = t - (16 - j) / 16 * length;
    ctx.globalAlpha = alpha * (j + 1) / 16;
    line(ctx, [pointAt(route, s), pointAt(route, s + length / 16)], color, width);
  }
  ctx.globalAlpha = alpha;
  halo(ctx, p, 24, color, 0.82);
  dot(ctx, p, width * 1.35, color);
  dot(ctx, p, width * 0.85, '#FFFADF');
  ctx.restore();
}

// Reuse a single drawing surface. Video encoding waits for backpressure
// before requesting the next frame, so the frame count does not set RSS.
export function loop(base, paint) {
  const { canvas, ctx } = stage(base.width / 1280);
  return t => {
    // Fractional preview scales can leave a partially covered edge pixel.
    // Clear it before compositing, so a seek always restores the same frame.
    ctx.clearRect(-1,-1,1282,722);
    ctx.drawImage(base, 0, 0, 1280, 720);
    ctx.save();
    paint(ctx, fract(t));
    ctx.restore();
    return canvas;
  };
}

export function flowNodes(count) {
  if (!Number.isInteger(count) || count < 3 || count > 5) throw Error('流程需要 3–5 个节点');
  return Array.from({ length: count }, (_, i) => [Math.round(160 + i * 960 / (count - 1)), 470]);
}

function routeScene(page, canvas, ctx, photo) {
  const points = flowNodes(page.flow.length);
  if (photo) {
    still(ctx, photo);
    fill(ctx, gradient(ctx, [0, 0, 1240, 120], [[0, '#061322EA'], [0.62, '#07172BB7'], [1, '#07172940']]));
    fill(ctx, gradient(ctx, [0, 36, 0, 720], [[0, '#06132200'], [0.56, '#07172965'], [1, '#020C17FF']]));
  } else {
    fill(ctx, gradient(ctx, [0, 0, 1080, 760], [[0, '#030F1E'], [0.7, '#0D2A45'], [1, '#061424']]));
    const random = randomSequence([page.title, page.id, ...page.flow].join('/'));
    const tilt = random() - 0.5;
    for (let row = 0; row < 58; row++) {
      const depth = (row / 57) ** 1.55;
      const path = Array.from({ length: 156 }, (_, i) => {
        const u = i / 155;
        const y = (1 - depth) * (312 + 72 * Math.sin(u * 6 + tilt) + 60 * Math.cos(u * 3 + tilt)) + depth * 895;
        return [u * 1280, y + 43 * Math.sin(u * 11 + 5 * depth) * Math.sin(depth * Math.PI)];
      });
      line(ctx, path, row % 7 === 0 ? '#8ED8FC48' : '#6FBADF20', 0.8);
    }
    fill(ctx, gradient(ctx, [0, 0, 0, 720], [[0, '#020E1CEC'], [0.49, '#03132622'], [1, '#051422BA']]));
  }
  line(ctx, points, '#A5DDF989', 1.6);
  for (const [i, p] of points.entries()) {
    if (i) {
      const x = (p[0] + points[i-1][0]) / 2;
      line(ctx, [[x-7,p[1]-7],[x,p[1]],[x-7,p[1]+7]], '#D2EFFF', 2.2);
    }
    dot(ctx, p, 23, '#0A1F33');
    dot(ctx, p, 22, '#9DDCF8', 1.5);
    dot(ctx, p, 5, '#F8FCFE');
  }
  return loop(canvas, (c, t) => {
    const travel = (t * 1.32 - 0.05);
    c.save();
    c.globalAlpha = smooth(Math.min(t / 0.08, (1 - t) / 0.15));
    if (travel >= 0) packet(c, points, travel, '#FFB557', 0.145, 3.5);
    for (const [i, p] of points.entries()) {
      const delay = travel - i / (points.length - 1);
      if (delay < -0.08 || delay >= 0.24) continue;
      const progress = (delay + 0.08) / 0.32;
      c.save();
      c.globalAlpha *= Math.sin(Math.PI * progress);
      pulse(c, p, progress, '#FFBF79', 63);
      dot(c, p, 22, '#FFBF79', 2.8);
      c.restore();
    }
    c.restore();
  });
}

// Independent dust motes fall through a slanted beam, with continuous entry
// and exit. The photograph, ceramic edges and underlying type stay fixed.
function morningLight(canvas,rand,right,white,variant){
  const motes=Array.from({length:white?29:105},()=>({
    x:rand(),y:rand(),speed:rand()>.84?2:1,phase:rand()*TAU,r:.7+rand()**3*3.9
  }));
  if(white){
    const ctx=canvas.getContext('2d');
    const width=variant==='gallery'?1050:variant==='table'?339:430;
    const y=variant==='gallery'?687:647;
    const arc=Array.from({length:90},(_,j)=>{
      const s=j/89;
      return [74+s*width,y+Math.sin(s*TAU)*6*s];
    });
    line(ctx,arc,'#D7B592',1.4);
    return loop(canvas,(c,t)=>{
      for(let j=0;j<3;j++){
        const u=fract(t+j/3);
        c.save();c.globalAlpha=Math.sin(Math.PI*u);
        packet(c,arc,u,'#A64B21',.23,3.5);
        c.restore();
      }
    });
  }
  return loop(canvas,(c,t)=>{
    for(const m of motes){
      const v=fract(m.y+t*m.speed),a=TAU*t+m.phase;
      const x=790+m.x*484-185*v+29*Math.cos(a);
      const y=4+v*570+18*Math.sin(a);
      const p=[right?1280-x:x,y];
      c.save();
      c.globalAlpha=(.54+.26*Math.sin(2*a))*Math.sin(v*Math.PI)**2;
      dot(c,p,m.r*2.7,'#FFCA6831');
      dot(c,p,m.r,'#FFE7ADE5');
      c.restore();
    }
  });
}

export function readingPlate(page) {
  const text=page.title+'\n'+page.body;
  return page.variant==='plate' && page.theme==='warm' && !page.caption &&
    page.title.length<=17 && page.body.length>0 && page.body.length<=48 &&
    /窗/u.test(text) && /桌/u.test(text) && /读|书房|图书|书架/u.test(text) &&
    !/没有|不设|不放|不要|未设|未放|不存在|无窗|不靠窗/u.test(text);
}

export async function photoScene(page, file, scale = 1.5) {
  const { canvas, ctx } = stage(scale);
  const { variant } = page;
  if (variant === 'flow') return routeScene(page, canvas, ctx, file && await loadImage(await readFile(file)));
  const white = ['plate', 'table', 'gallery'].includes(variant);
  const right = variant === 'right';
  const full = ['closing', 'cover'].includes(variant);
  const rand = randomSequence([page.id, page.title, page.body].join('/'));
  const warm=page.theme==='warm';
  const ink = warm?'#20140E':'#071729';
  if (white) {
    fill(ctx, warm?'#FAF2E5':'#F2F5F6');
  } else if (file) {
    const photo = await loadImage(await readFile(file));
    if (full) {
      still(ctx, photo);
      fill(ctx, gradient(ctx, [0, 680, 1240, 60], warm?
        [[0,'#140C08E8'],[.45,'#170C0698'],[.8,'#240E0100']]:
        [[0, '#030B18FC'], [0.48, '#051121C9'], [1, '#03132317']]));
    } else {
      still(ctx, photo, right ? 0 : 390, 0, 890, 720);
      fill(ctx, gradient(ctx, right ? [0, 0, 840, 0] : [1280, 0, 440, 0],
        [[0, ink + '08'], [0.5, ink + '65'], [0.77, ink + 'E1'], [1, ink]]));
    }
  } else {
    const palette = warm?['#683B23','#773E28','#51372B']:['#153849', '#202948', '#07383B', '#3B2B26'];
    fill(ctx, gradient(ctx, right ? [1250, 0, 150, 650] : [0, 0, 1180, 640],
      [[0, warm?'#180E0A':'#061421'], [1, palette[Math.floor(rand() * palette.length)]]]));
  }
  if(full && file && page.weather){
    return loop(canvas,weatherLayer(page.weather,rand));
  }
  if(page.vignette==='reading' && readingPlate(page)){
    const {readingRoom}=await import('./folio.js');
    return readingRoom(canvas,ctx,rand);
  }
  if((warm&&(file || white)) || (page.theme==='workshop' && file && full))return morningLight(canvas,rand,right,white,variant);
  const accent = white ? '#B64D16' : '#FFD098', blue = white ? '#187598' : '#8ADEFB';
  const paths = [];
  const amplitude = 65 + rand() * 100, frequency = 1.9 + rand() * 2.6;
  const count = white ? 7 : file ? 4 : 39;
  for (let j = 0; j < count; j++) {
    const phase = j / count;
    const route = Array.from({ length: 135 }, (_, i) => {
      const u = i / 134;
      const wave = Math.sin(u * frequency + 2.9 * phase + page.id);
      let x = 575 + u * 765, y = 442 + (phase - 0.5) * 310 + wave * amplitude * u - u * 168;
      if (white) {
        x = 72 + u * (variant === 'table' ? 390 : variant === 'gallery' ? 1136 : 480);
        y = (variant === 'gallery' ? 675 : 630) + (phase - 0.5) * 21 + wave * u * 24;
      } else if (file) {
        y = 647 + (phase - 0.5) * 15 + wave * u * 14 - u * 27;
      }
      return [right ? 1280 - x : x, y];
    });
    paths.push(route);
    line(ctx, route, (j % 8 === 0 ? accent : blue) + (file ? '77' : '52'), j % 8 === 0 ? 1.5 : 0.9);
  }
  return loop(canvas, (c, t) => {
    for (const i of [0.02, 0.35, 0.64]) {
      const q = fract(t + i);
      c.save();
      c.globalAlpha = Math.sin(Math.PI * q) ** 2;
      packet(c, paths[Math.floor(i * count)], q, i < 0.1 ? accent : blue, 0.12, white ? 2.6 : 3.2);
      c.restore();
    }
  });
}
