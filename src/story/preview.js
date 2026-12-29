import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { NS, descendants, elements, loadPackage, parseXml, readXml, serialize } from '../package.js';
import { clamp, smooth } from './canvas.js';
import { two, writeJSON } from './run.js';
import { readClip, probeVideo } from './video.js';
import { sha256 } from './document.js';

// Render the actual saved deck twice. Matting keeps native font fallback,
// line breaks, transparency, photos and all manual edits in the preview.
async function masks(run, bytes, matches, color) {
  const work = await loadPackage(bytes);
  for (const m of matches) {
    if (!m.target) continue;
    const doc = await readXml(work, m.file);
    const content = descendants(doc, NS.p, 'cSld')[0], tree = descendants(content, NS.p, 'spTree')[0];
    const pic = elements(tree).find(n => n.localName === 'pic' &&
      descendants(n, NS.p, 'cNvPr')[0]?.getAttribute('id') === m.target);
    if (!pic) throw Error('没有找到本次生成的原图，无法合成预览');
    const bg = elements(content).find(n => n.localName === 'bg');
    if (bg) content.removeChild(bg);
    tree.removeChild(pic);
    const mask = parseXml(`<p:bg xmlns:p="${NS.p}" xmlns:a="${NS.a}"><p:bgPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>`);
    content.insertBefore(doc.importNode(mask.documentElement, true), tree);
    work.file(m.file, serialize(doc));
  }
  const input = path.join(run.dir, color + '.pptx');
  await writeFile(input, await work.generateAsync({ type: 'nodebuffer' }), { flag: 'wx', mode: 0o600 });
  const res = await run.office(['render', input, '--out', path.join(run.dir, color), '--scale', '2']);
  if (res.detail.files.length !== matches.length) throw Error('蒙版渲染页数不完整');
  return res.detail.files.map(f => f.path);
}

export async function pixels(file) {
  const im = await loadImage(await readFile(file));
  const c = createCanvas(im.width, im.height).getContext('2d');
  c.drawImage(im, 0, 0);
  return c.getImageData(0, 0, im.width, im.height);
}

export function unmatte(dark, light) {
  if (dark.width !== light.width || dark.height !== light.height) throw Error('蒙版分辨率不一致');
  const a = dark.data, b = light.data;
  for (let i = 0; i < a.length; i += 4) {
    const alpha = 255 - Math.round((b[i] - a[i] + b[i+1] - a[i+1] + b[i+2] - a[i+2]) / 3);
    a[i + 3] = alpha;
    if (alpha === 255) continue;
    for (let j = i; j <= i + 2; j++) a[j] = alpha > 0 ? Math.round(a[j] * 255 / alpha) : 0;
  }
  return dark;
}

export function previewCues(plan, page, width, height) {
  let at = 0, end = 0;
  return page.steps.flatMap(step => {
    at = (step.trigger === 'withPrev' ? at : end) + step.delay;
    end = at + step.duration;
    return step.targets.map(id => {
      const obj = page.objects.find(o => o.id === id);
      const b = obj.bounds;
      const x = Math.max(0, Math.round(b.x * width / plan.size.width));
      const y = Math.max(0, Math.round(b.y * height / plan.size.height));
      const w = Math.min(width, Math.round((b.x + b.w) * width / plan.size.width)) - x;
      const h = Math.min(height, Math.round((b.y + b.h) * height / plan.size.height)) - y;
      return { x, y, w, h, id, at, effect: step.effect, duration: step.duration, picture: obj.type === 'pic' };
    }).filter(o => o.w > 0 && o.h > 0);
  });
}

export function isolatedCues(cues, matte) {
  // A bounding box can include a few transparent pixels of padding. Only
  // occupied intersections need to be kept together in the still layer.
  const overlaps = (a, b) => {
    const x = Math.max(a.x,b.x), y = Math.max(a.y,b.y);
    const right = Math.min(a.x+a.w,b.x+b.w), bottom = Math.min(a.y+a.h,b.y+b.h);
    if (x>=right || y>=bottom) return false;
    if (!matte || (right-x)*(bottom-y)>100000) return true;
    for (let j=y;j<bottom;j++) for (let i=x;i<right;i++) {
      if (matte.data[(j*matte.width+i)*4+3]) return true;
    }
    return false;
  };
  // Preserve intentional overlaps as a single, stationary layer in both
  // the interactive player and the continuous movie.
  return cues.filter(c => !cues.some(o => o !== c && overlaps(c, o)));
}

function overlayStream(matte, cues, fps) {
  const { width: w, height: h } = matte;
  const src = createCanvas(w, h), fg = src.getContext('2d');
  fg.putImageData(matte, 0, 0);
  const base = createCanvas(w, h), baseCtx = base.getContext('2d');
  baseCtx.drawImage(src, 0, 0);
  const out = createCanvas(w, h).getContext('2d');
  const layers = isolatedCues(cues,matte);
  for (const { x, y, w, h } of layers) baseCtx.clearRect(x, y, w, h);
  const n = Math.ceil(Math.max(0, ...layers.map(c => c.at + c.duration)) * fps / 1000);
  return (async function* () {
    for (let i = 0; i <= n; i++) {
      out.clearRect(0, 0, w, h);
      out.drawImage(base, 0, 0);
      for (const cue of layers) {
        const { x, y, w: sw, h: sh } = cue;
        const u = clamp((1000 * i / fps - cue.at) / cue.duration);
        if (!u) continue;
        out.save();
        const dy = cue.effect === 'rise' ? Math.round(24 * (1 - u) ** 3) : 0;
        const width = cue.effect === 'wipe' ? Math.max(1, Math.ceil(sw * (1 - (1 - u) ** 2.2))) : sw;
        out.globalAlpha = smooth(u * (cue.effect === 'wipe' ? 2.6 : 1.23));
        out.drawImage(src, x, y, width, sh, x, y + dy, width, sh);
        out.restore();
      }
      yield Buffer.from(out.getImageData(0, 0, w, h).data.buffer);
    }
  })();
}

const ff = ['-nostdin', '-loglevel', 'error', '-n', '-filter_complex_threads', '2'];
const h264 = ['-an', '-c:v', 'libx264', '-threads', '5', '-preset', 'veryfast',
  '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];

// Keep the typography in the HTML at the original resolution. Only the
// moving background and the alternate continuous film use a lower bitrate.
async function transcodeMobile(run, source, target, original, bytes) {
  const input = bytes ? ['-f','mp4','-i','pipe:0'] : ['-i',source];
  await run.exec('ffmpeg', [...ff, '-threads','2', ...input, '-map','0:v:0',
    '-vf','scale=1280:720:flags=lanczos,setsar=1', ...h264, '-crf','22',
    '-maxrate','1350k','-bufsize','2700k','-map_metadata','-1',target],
  {input:bytes ? [bytes] : undefined, timeout:1200000});
  const meta = await probeVideo(run.exec, target);
  if (meta.width!==1280 || meta.height!==720 || meta.fps!==original.fps || meta.audio ||
      meta.durationMs!==original.durationMs || meta.frames!==original.frames) {
    throw Error('移动版和原版时长、帧率或画幅不符');
  }
  return {...meta,sha256:sha256(await readFile(target))};
}

export async function mobilePreview(run, sceneDir, preview) {
  const file = path.join(run.dir,'preview-mobile.mp4');
  const report = {file,...await transcodeMobile(run,preview.file,file,preview),clips:[]};
  const base = path.join(run.dir,'mobile-clips');
  await mkdir(base);
  const done = new Map();
  const compact = async record => {
    const bytes = await readClip(sceneDir,record);
    const name = record.clip.file;
    const target = path.join(base,name);
    if (!done.has(name)) {
      const meta = await transcodeMobile(run,undefined,target,record.clip,bytes);
      done.set(name,record.clip.sha256);
      report.clips.push({file:name,...meta});
    }
    if (done.get(name)!==record.clip.sha256) throw Error('相同名称的镜头内容不一致');
    return readFile(target);
  };
  return {report,compact};
}

// Follow the package in the direction of travel. Related quantitative
// graphics dissolve in place to keep their labels legible.
export function transitionFor(from,to) {
  if (from==='word-conveyor' && to==='word-route') return 'smoothleft';
  if (from==='word-water' && to==='word-wind') return 'smoothup';
  return 'fade';
}

async function renderSegment(run, dir, m, matte, plan, target) {
  const clip = m.record.clip;
  await readClip(dir, m.record);
  const video = path.resolve(dir, clip.file);
  const { width, height } = matte;
  const rate = clip.fps;
  if (width !== 1920 || height !== 1080 || ![24, 30].includes(rate)) throw Error('连续预览需要宽屏 16:9 和 24 或 30 fps 素材');
  const cues = previewCues(plan, plan.slides[m.page - 1], width, height);
  const filter = `[0:v]scale=${width}:${height}:flags=lanczos,setsar=1[bg];[bg][1:v]overlay=eof_action=repeat:format=yuv420[out]`;
  await run.exec('ffmpeg', [...ff, '-threads', '2', '-i', video, '-f', 'rawvideo', '-pix_fmt', 'rgba',
    '-s', width + 'x' + height, '-r', String(rate), '-i', 'pipe:0', '-filter_complex', filter,
    '-map', '[out]', ...h264, '-crf', '15', target], { input: overlayStream(matte, cues, rate), timeout: 360000 });
  const info = await probeVideo(run.exec, target);
  if (info.frames !== clip.frames || info.durationMs !== clip.durationMs || info.fps !== rate ||
      info.audio || info.width !== width || info.height !== height) throw Error('预览和原片时长、帧率或画幅不一致');
  await readClip(dir, m.record);
  return { page: m.page, scene: m.scene, file: path.basename(target), cues, ...info,
    sha256: sha256(await readFile(target)) };
}


// Extend the end of every shot by the overlap, so crossfades never steal
// reading time or shift the chapter boundaries.
export async function joinSegments(run, segments, base, file) {
  if (!segments.length || segments.length > 60) throw Error('没有可用的预览片段，或片段过多');
  const fps = segments[0].fps;
  const args = [], filters = [];
  const overlap = 0.5;
  let total = 0, result;
  for (const [i, segment] of segments.entries()) {
    if (segment.fps !== fps || !/^\d\d\.mp4$/.test(segment.file)) throw Error('片段帧率或名称异常');
    args.push('-threads', '1', '-i', path.join(base, segment.file));
    const pad = i === segments.length - 1 ? '' : `,tpad=stop_mode=clone:stop_duration=${overlap}`;
    filters.push(`[${i}:v]settb=AVTB,setpts=PTS-STARTPTS,format=yuv444p${pad}[s${i}]`);
    if (i) {
      segment.transition = transitionFor(segments[i-1].scene, segment.scene);
      filters.push(`[${result}][s${i}]xfade=transition=${segment.transition}:duration=${overlap}:offset=${total / 1000}[v${i}]`);
    }
    result = i ? 'v' + i : 's0';
    segment.startMs = total;
    total += segment.durationMs;
  }
  filters.push(`[${result}]fade=in:st=0:d=0.40,fade=out:st=${total / 1000 - 0.62}:d=0.62,format=yuv420p[final]`);
  await run.exec('ffmpeg', [...ff, ...args, '-filter_complex', filters.join(';'), '-map', '[final]',
    ...h264, '-r', String(fps), '-crf', '16', file], { timeout: 1200000 });
  const meta = await probeVideo(run.exec, file);
  if (meta.durationMs !== total || meta.frames !== segments.reduce((n, s) => n + s.frames, 0)) {
    throw Error('转场后时长或帧数不符合原片 ' + JSON.stringify(meta));
  }
  return meta;
}

// One render per matched slide, even when the same run also exports a
// continuous film. Hidden or unmatched pages remain untouched in PPTX.
export async function composeSegments(run, sceneDir, { static: input, matches, plan, sourceSha256 }) {
  const selected = matches.filter(m => m.target && m.record.clip);
  if (!selected.length) return [];
  const bytes = await readFile(input);
  if (sourceSha256 !== sha256(bytes)) throw Error('绘制预览前静态稿已变化，请基于当前稿重新编排');
  const dark = await masks(run, bytes, matches, '000000');
  const light = await masks(run, bytes, matches, 'FFFFFF');
  const base = path.join(run.dir, 'segments');
  await mkdir(base);
  const segments = [];
  for (const m of selected) {
    const id = two(m.page);
    const matte = unmatte(await pixels(dark[m.page - 1]), await pixels(light[m.page - 1]));
    const canvas = createCanvas(matte.width, matte.height);
    canvas.getContext('2d').putImageData(matte, 0, 0);
    const layer = canvas.toBuffer('image/png');
    await writeFile(path.join(base, id + '.png'), layer, { mode: 0o600, flag: 'wx' });
    const segment = await renderSegment(run, sceneDir, m, matte, plan, path.join(base, id + '.mp4'));
    segment.layerSha256 = sha256(layer);
    segments.push(segment);
    await writeJSON(path.join(base, 'index.json'), segments);
    process.stderr.write(`预览 ${id}  ${segment.frames} 帧\n`);
  }
  return segments;
}

export async function checkSegment(base, segment) {
  const id = two(segment.page);
  const file = path.join(base, id + '.mp4');
  const layer = await readFile(path.join(base, id + '.png'));
  if (segment.file !== id + '.mp4' || segment.layerSha256 !== sha256(layer) ||
      segment.sha256 !== sha256(await readFile(file))) throw Error('合成镜头或前景已变化，请重新生成');
  return { file, layer };
}

export async function makePreview(run, sceneDir, deck) {
  const { static: input, matches, sourceSha256 } = deck;
  const visible = matches.filter(m => m.preserved !== '隐藏页');
  const unbound = visible.filter(m => !m.target || !m.record.clip).map(m => m.page);
  if (unbound.length) throw Error('以下页面没有匹配的连续场景，未擅自改动或跳过它们 ' + unbound.join('、'));
  const base = path.join(run.dir, 'segments');
  const segments = deck.composed ?? await composeSegments(run, sceneDir, deck);
  if (deck.composed) {
    if (sourceSha256 !== sha256(await readFile(input)) || segments.length !== visible.length ||
        segments.some((s,i) => s.page !== visible[i].page)) throw Error('预览的静态稿或镜头与保存的页序不一致');
    for (const segment of segments) await checkSegment(base, segment);
  }
  const file = path.join(run.dir, 'preview.mp4');
  const meta = await joinSegments(run, segments, base, file);
  const report = { input, sourceSha256, file, ...meta, segments, sha256: sha256(await readFile(file)),
    method: '根据 GenOffice 的黑白蒙版和当前页时间表离线合成，不是演示软件录屏' };
  await writeJSON(path.join(run.dir, 'preview.json'), report);
  return report;
}
