import path from 'node:path';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { GifReader, GifWriter } from 'omggif';
import { NS, descendants, elements, loadPackage, parseXml, readXml, serialize } from '../package.js';
import { sha256 } from './document.js';
import { two } from './run.js';

const difference = (a, b, i) => Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i+1] - b[i+1]), Math.abs(a[i+2] - b[i+2]));

// Keep the original JPEG underneath a transparent animation. Only pixels
// that actually change are quantized. High-detail photography, annotations
// and text outside the moving paths retain their original resolution.
function frameSource(scene, phase, width) {
  const height = width * 9 / 16;
  const scaled = createCanvas(width, height), c = scaled.getContext('2d');
  c.imageSmoothingQuality = 'medium';
  return t => {
    const src = scene(phase + t);
    if (src.width === width && src.height === height) return src.data();
    c.drawImage(src, 0, 0, width, height);
    return scaled.data();
  };
}

function quantizer(colors) {
  const lut = new Uint8Array(1 << 18);
  const channels = colors.slice(0, 255).map(c => [c >> 16, (c >> 8) & 255, c & 255]);
  return (data, i) => {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const k = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
    if (lut[k]) return lut[k] - 1;
    let best = Infinity, pick = 0;
    for (let n = 0; n < channels.length; n++) {
      const c = channels[n];
      const d = 2 * (c[0] - r) ** 2 + 4 * (c[1] - g) ** 2 + (c[2] - b) ** 2;
      if (d < best) { best = d; pick = n; }
    }
    lut[k] = pick + 1;
    return pick;
  };
}

async function paletteAndArea(exec, paint, original, width, tolerance, palFile) {
  const height = width * 9 / 16;
  let left = width, bottom = 0, right = 0, top = height;
  async function* samples() {
    // Weight the palette toward both the light being drawn and the
    // underlying colors that must be restored after it passes.
    for (let j = 1; j < 16; j++) {
      const f = Buffer.from(paint(j / 16));
      const prev = Buffer.alloc(f.length);
      for (let i = 0; i < f.length; i += 4) {
        if (difference(f, original, i) < tolerance) {
          f.writeUInt32LE(0, i);
          continue;
        }
        const x = (i >> 2) % width, y = Math.floor((i >> 2) / width);
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
        prev.writeUInt32LE(original.readUInt32LE(i), i);
      }
      yield f;
      yield prev;
    }
  }
  await exec('ffmpeg', ['-nostdin', '-loglevel', 'error', '-n', '-f', 'rawvideo', '-pixel_format', 'rgba',
    '-video_size', width + 'x' + height, '-i', 'pipe:0', '-vf', 'palettegen=reserve_transparent=1',
    '-frames:v', '1', palFile], { input: samples() });
  if (left > right || top > bottom) throw Error('场景在采样时没有可见变化');
  const image = await loadImage(await readFile(palFile));
  const ctx = createCanvas(16, 16).getContext('2d');
  ctx.drawImage(image, 0, 0);
  const data = ctx.getImageData(0, 0, 16, 16).data;
  const palette = Array.from({ length: 256 }, (_, i) => (data[4*i] << 16) | (data[4*i+1] << 8) | data[4*i+2]);
  const x = Math.max(0, left - 32), y = Math.max(0, top - 32);
  return { palette, box: { x, y, w: Math.min(width, right + 33) - x, h: Math.min(height, bottom + 33) - y, width, height } };
}

function gifData(paint, first, box, palette, duration, fps, tolerance) {
  const { x, y, w, h, width, height } = box;
  const quantize = quantizer(palette);
  const frames = Math.round(fps * duration);
  const buffer = Buffer.alloc(12 * 1024 * 1024);
  const writer = new GifWriter(buffer, width, height, { palette, loop: 0 });
  const offset = writer.getOutputBufferPosition();
  const initial = new Uint8Array(w * h).fill(255);
  const last = new Uint8Array(w * h).fill(255);
  const delta = new Uint8Array(w * h);
  const settings = i => ({ transparent: 255, disposal: 1, delay:
    Math.round((i + 1) * 100 / fps) - Math.round(i * 100 / fps) });
  let moved = 0;
  for (let j = 1; j < frames; j++) {
    const f = paint(j / frames);
    let l = w, r = -1, t = h, b = -1;
    delta.fill(255);
    for (let row = 0; row < h; row++) {
      let pos = row * w, i = 4 * ((y + row) * width + x);
      for (let col = 0; col < w; col++, i += 4, pos++) {
        let color = initial[pos];
        if (difference(first, f, i) >= tolerance) {
          color = quantize(f, i);
          if (initial[pos] === 255) initial[pos] = last[pos] = quantize(first, i);
        }
        if (color === last[pos]) continue;
        delta[pos] = last[pos] = color;
        if (col < l) l = col;
        if (col > r) r = col;
        if (row < t) t = row;
        if (row > b) b = row;
      }
    }
    if (r < l) { writer.addFrame(0, 0, 1, 1, [255], settings(j)); continue; }
    moved++;
    const dw = r - l + 1, dh = b - t + 1;
    for (let row = 0; row < dh; row++) {
      const start = (row + t) * w + l;
      delta.copyWithin(row * dw, start, start + dw);
    }
    // GifWriter encodes its entire input view, even when width * height
    // describes a smaller rectangle. Never pass the unused backing tail.
    const count = writer.addFrame(x + l, y + t, dw, dh, delta.subarray(0, dw * dh), settings(j));
    if (count > buffer.length) throw Error('动态图过大，请降低动态分辨率');
  }
  // Only after the entire pass is the union of all changed pixels known.
  // Repaint that union in frame zero to avoid trails at the loop seam.
  // Keep one full-bleed, transparent coordinate system. Rounding the
  // placement of many cropped rectangles in EMUs can misalign fine lines.
  const header = Buffer.alloc(2 * width * height + 4096);
  const firstFrame = new GifWriter(header, width, height, { palette, loop: 0 });
  const firstPixels = new Uint8Array(width * height).fill(255);
  for (let row = 0; row < h; row++) firstPixels.set(initial.subarray(row * w, (row + 1) * w), (row + y) * width + x);
  const count = firstFrame.addFrame(0, 0, width, height, firstPixels, settings(0));
  if (moved < 3 || count > header.length) throw Error('动图缺少可见运动或首帧异常');
  const result = Buffer.concat([header.subarray(0, count), buffer.subarray(offset, writer.end())]);
  return { result, frames, moved, coverage: initial.reduce((n, c) => n + (c !== 255), 0) / (w * h) };
}

export function verifyLoop(data, record) {
  if (!record?.box || !Number.isInteger(record.frames) || record.frames < 16 || record.frames > 360 ||
      !Number.isInteger(record.durationMs) || record.durationMs < 2000 || record.durationMs > 12000 ||
      data.length < 13 || data.length > 12 * 1024 * 1024) throw Error('动图参数超出支持范围');
  position(record.box, { width: 1920, height: 1080 });
  const reader = new GifReader(data);
  if (reader.loopCount() !== 0 || reader.numFrames() !== record.frames ||
      reader.width !== record.box.w || reader.height !== record.box.h) throw Error('循环图的帧数、边界或循环参数不符');
  let ms = 0;
  const decoded = Buffer.alloc(reader.width * reader.height * 4);
  const samples = new Set();
  let start;
  for (let i = 0; i < reader.numFrames(); i++) {
    const frame = reader.frameInfo(i);
    if (frame.disposal !== 1 || frame.transparent_index !== 255 || !frame.delay ||
        frame.x + frame.width > reader.width || frame.y + frame.height > reader.height) throw Error('增量帧不完整');
    reader.decodeAndBlitFrameRGBA(i, decoded);
    if (i === 0) start = sha256(decoded);
    if (i % Math.max(1, Math.floor(reader.numFrames() / 11)) === 0) samples.add(sha256(decoded));
    ms += frame.delay * 10;
  }
  if (ms !== record.durationMs || sha256(data) !== record.sha256 || samples.size < 3) throw Error('动图长度、运动或摘要不符');
  reader.decodeAndBlitFrameRGBA(0, decoded);
  if (sha256(decoded) !== start) throw Error('循环首帧没有完全还原运动区域');
  return {seamRestored:true, distinctDecoded:samples.size};
}

export async function encodeLoop(exec, directory, page, paint, { width = 1024, fps = 16, tolerance = 10,
  maxBytes = 12 * 1024 * 1024 } = {}) {
  if (!Number.isInteger(width) || width % 16 || width < 320 || width > 1920 || !Number.isInteger(fps) || fps < 8 || fps > 30 ||
      !Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 12 * 1024 * 1024 ||
      !Number.isInteger(page.duration) || page.duration < 2 || page.duration > 12 || !Number.isInteger(tolerance) || tolerance < 1 || tolerance > 32) {
    throw Error('动图尺寸、帧率、时长或阈值无效');
  }
  const stem = two(page.id), file = stem + '.gif';
  const attempts=[];
  for (let i=0;i<7;i++) {
    const render = frameSource(paint, page.phase, width);
    const original = Buffer.from(render(0));
    const name=stem+'-palette'+(i?'-'+(i+1):'')+'.png';
    const { box, palette } = await paletteAndArea(exec, render, original, width, tolerance, path.join(directory, name));
    let encoded;
    try { encoded=gifData(render, original, box, palette, page.duration, fps, tolerance); }
    catch (e) { if (!e.message.startsWith('动态图过大')) throw e; }
    const bytes=encoded?.result.length ?? null;
    attempts.push({width, fps, tolerance, bytes});
    if (encoded && bytes<=maxBytes) {
      const { result, ...stats }=encoded;
      const record = { file, activeRegion: box, box: { x: 0, y: 0, w: box.width, h: box.height, width: box.width, height: box.height },
        ...stats, fps, tolerance, attempts, maxBytes, durationMs: page.duration * 1000, bytes, sha256: sha256(result) };
      record.quality=verifyLoop(result, record);
      await writeFile(path.join(directory, file), result, { mode: 0o600, flag: 'wx' });
      return record;
    }
    if (width === 320 && fps <= 10) break;
    const ratio=bytes ? Math.sqrt(maxBytes/bytes)*0.96 : 0.72;
    if (width<=560 || ratio<0.65) fps=Math.max(Math.min(fps,10),Math.floor(fps*0.86));
    width=Math.max(320,Math.floor(width*Math.max(0.52,ratio)/16)*16);
    tolerance=Math.min(22,tolerance+1);
  }
  throw Error(`第 ${page.id} 页连续动画无法在 ${maxBytes} 字节内保留可用画质，请精简图片或分卷`);
}


const find = (node, name, ns = NS.p) => descendants(node, ns, name)[0];
const relFile = file => path.posix.join(path.posix.dirname(file), '_rels', path.posix.basename(file) + '.rels');

function position(box, size) {
  const { width, height, x, y, w, h } = box;
  if (![width, height, x, y, w, h].every(Number.isInteger) || width > 1920 || height > 1080 ||
      width <= 0 || height <= 0 || x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > width || y + h > height) {
    throw Error('动态图超出画布');
  }
  const sx = v => Math.round(v * size.width / width), sy = v => Math.round(v * size.height / height);
  return { x: sx(x), y: sy(y), cx: sx(x + w) - sx(x), cy: sy(y + h) - sy(y) };
}

export async function readLoop(dir, record) {
  const item = record.loop;
  if (!item || !/^\d{2}\.gif$/.test(item.file) || !/^[a-f0-9]{64}$/.test(item.sha256)) throw Error('缺少有效的循环图');
  const file = path.join(dir, item.file);
  const info = await stat(file);
  if (!info.isFile() || info.size > 12 * 1024 * 1024 || item.bytes !== info.size ||
      item.durationMs !== record.duration * 1000) throw Error('循环图的大小或时长异常');
  const data = await readFile(file);
  verifyLoop(data, item);
  return data;
}

export async function addLoops(native, matches, size, directory) {
  const bindings = matches.filter(m => m.target && m.record.loop);
  if (!bindings.length) return null;
  const zip = await loadPackage(native);
  const types = await readXml(zip, '[Content_Types].xml');
  const media = [];
  const gif = descendants(types, types.documentElement.namespaceURI, 'Default')
    .find(n => n.getAttribute('Extension').toLowerCase() === 'gif');
  if (gif && gif.getAttribute('ContentType') !== 'image/gif') throw Error('原演示中的 GIF 类型异常');
  if (!gif) {
    const def = types.createElementNS(types.documentElement.namespaceURI, 'Default');
    def.setAttribute('Extension', 'gif');
    def.setAttribute('ContentType', 'image/gif');
    types.documentElement.appendChild(def);
    zip.file('[Content_Types].xml', serialize(types));
  }
  let total = native.length;
  for (const binding of bindings) {
    const { record, file, target, page } = binding;
    const item = record.loop;
    const box = position(item.box, size);
    const data = await readLoop(directory, record);
    const doc = await readXml(zip, file);
    const tree = find(doc, 'spTree');
    const poster = elements(tree).find(n => n.localName === 'pic' && find(n, 'cNvPr')?.getAttribute('id') === target);
    if (!poster || ['0', 'false'].includes(doc.documentElement.getAttribute('show')) ||
        descendants(doc, NS.p, 'spTgt').some(n => n.getAttribute('spid') === target)) throw Error('图片不可叠放动效');
    const id = String(1 + Math.max(...descendants(doc, NS.p, 'cNvPr').map(n => Number(n.getAttribute('id')))));
    const rels = await readXml(zip, relFile(file));
    const existing = new Set(descendants(rels, NS.rel, 'Relationship').map(n => n.getAttribute('Id')));
    let n = 1;
    while (existing.has('rIdLoop' + n)) n++;
    const rid = 'rIdLoop' + n;
    const part = 'ppt/media/loop-' + item.sha256.slice(0, 24) + '.gif';
    if (zip.file(part)) {
      if (!(await zip.file(part).async('nodebuffer')).equals(data)) throw Error('媒体文件名冲突');
    } else {
      total += data.length;
      if (total > 32 * 1024 * 1024) throw Error('动态素材超出容量预算，请降低分辨率或分卷处理');
      zip.file(part, data);
    }
    const rel = rels.createElementNS(NS.rel, 'Relationship');
    rel.setAttribute('Id', rid);
    rel.setAttribute('Type', NS.r + '/image');
    rel.setAttribute('Target', '../' + part.slice(4));
    rels.documentElement.appendChild(rel);
    const xml = `<p:pic xmlns:p="${NS.p}" xmlns:a="${NS.a}" xmlns:r="${NS.r}">
      <p:nvPicPr><p:cNvPr id="${id}" name="Loop ${page}" descr="演示时自动播放的局部动图"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>
      <p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
      <p:spPr><a:xfrm><a:off x="${box.x}" y="${box.y}"/><a:ext cx="${box.cx}" cy="${box.cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
    </p:pic>`;
    tree.insertBefore(doc.importNode(parseXml(xml).documentElement, true), poster.nextSibling);
    zip.file(file, serialize(doc));
    zip.file(relFile(file), serialize(rels));
    media.push({ page, file, part, rid, id, target, box, frames: item.frames, durationMs: item.durationMs, sha256: item.sha256 });
  }
  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  const structural = await validateLoops(native, buffer, media);
  return { buffer, media, structural };
}

// Verify the serialized package, not just the in-memory objects that were
// used to write it. Removing the new picture and relationship must restore
// the original slide and timeline, including the speaker's own edits.
export async function validateLoops(native, result, media) {
  const before = await loadPackage(native), after = await loadPackage(result);
  const touched = new Set(['[Content_Types].xml']);
  const types = await readXml(after, '[Content_Types].xml');
  if (!elements(types.documentElement).some(n => n.getAttribute('Extension')?.toLowerCase() === 'gif' &&
      n.getAttribute('ContentType') === 'image/gif')) throw Error('未找到 GIF 类型');
  for (const item of media) {
    const slide = await readXml(after, item.file);
    const pics = elements(find(slide, 'spTree'));
    const idx = pics.findIndex(p => p.localName === 'pic' && find(p, 'cNvPr')?.getAttribute('id') === item.id);
    if (idx < 1 || find(pics[idx - 1], 'cNvPr')?.getAttribute('id') !== item.target ||
        find(pics[idx], 'blip', NS.a)?.getAttributeNS(NS.r, 'embed') !== item.rid) throw Error('动图层级或图片关系错误');
    const shapeIds = descendants(slide, NS.p, 'cNvPr').map(n => n.getAttribute('id'));
    if (new Set(shapeIds).size !== shapeIds.length) throw Error('对象编号重复');
    const xf = find(pics[idx], 'xfrm', NS.a);
    for (const [prop, num] of Object.entries(item.box)) {
      if (find(xf, prop.startsWith('c') ? 'ext' : 'off', NS.a)?.getAttribute(prop) !== String(num)) throw Error('动图区域变化');
    }
    pics[idx].parentNode.removeChild(pics[idx]);
    if (serialize(slide) !== serialize(await readXml(before, item.file))) throw Error('插入动图时原页面被改写');
    const rels = await readXml(after, relFile(item.file));
    const rel = elements(rels.documentElement).find(r => r.getAttribute('Id') === item.rid);
    if (!rel || rel.getAttribute('Type') !== NS.r + '/image' || rel.hasAttribute('TargetMode') ||
        path.posix.join(path.posix.dirname(item.file), rel.getAttribute('Target')) !== item.part) throw Error('循环图未正确嵌入');
    rels.documentElement.removeChild(rel);
    if (serialize(rels) !== serialize(await readXml(before, relFile(item.file)))) throw Error('原有关系被改写');
    const data = await after.file(item.part).async('nodebuffer');
    if (sha256(data) !== item.sha256) throw Error('嵌入后动图内容变化');
    if (descendants(slide, NS.p, 'transition').some(n => n.hasAttribute('advTm') || n.getAttribute('advClick') !== '1')) throw Error('发现定时翻页');
    touched.add(item.file);
    touched.add(relFile(item.file));
  }
  for (const [name, entry] of Object.entries(before.files)) {
    if (!entry.dir && !touched.has(name) && (!after.file(name) ||
        !(await entry.async('nodebuffer')).equals(await after.file(name).async('nodebuffer')))) throw Error('无关部件变化 ' + name);
  }
  return { passed: true, clips: media.length, manualAdvance: true, allOriginalObjectsAndTimingPreserved: true,
    hashesAndLayersVerified: true, frames: media.reduce((n, m) => n + m.frames, 0) };
}
