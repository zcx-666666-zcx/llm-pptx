import path from 'node:path';
import { mkdir, readFile } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { sha256 } from './document.js';
import { checkSegment, pixels } from './preview.js';
import { probeVideo } from './video.js';
import { two, writeJSON } from './run.js';

const MiB = 1024 * 1024;
const limit = () => Error('动态稿将超过 30 MiB，请降低码率或分卷。原生动态稿已保留');

// Preserve inexpensive shots. Share the remainder by the square root of
// the encoded sizes so high-motion scenes get more room without starving
// table and typography shots. Only the embedded copies may be recompressed.
export function videoBudgets(sizes, available) {
  const result = sizes.map(n => Math.min(5 * MiB, n));
  if (available < 0) throw limit();
  if (result.reduce((n, size) => n + size, 0) <= available) return result;
  const order = result.map((_, i) => i).sort((i,j) => result[i] - result[j]);
  let weight = result.reduce((sum, n) => sum + Math.sqrt(n), 0);
  for (const i of order) {
    const w = Math.sqrt(result[i]);
    const share = Math.floor(available * w / weight);
    if (share < result[i] && share < 64 * 1024) throw limit();
    result[i] = Math.min(share, result[i]);
    available -= result[i];
    weight -= w;
  }
  return result;
}

// Quantize by luma, not RGB. H.264 4:2:0 legitimately subsamples saturated
// edges. Translucent pixels are free to change with the scene underneath.
export function checkForeground(matte, frame, boxes) {
  const { width, height, data } = matte;
  if (frame.width !== width || frame.height !== height) throw Error('抽帧与前景尺寸不符');
  const count = ({x,y,w,h,id}) => {
    let pixels = 0, changed = 0;
    for (let j=y; j<y+h; j++) for (let col=x; col<x+w; col++) {
      const k = 4 * (j * width + col);
      if (data[k+3] < 244) continue;
      pixels++;
      const d = (data[k]-frame.data[k])*0.299 + (data[k+1]-frame.data[k+1])*0.587
        + (data[k+2]-frame.data[k+2])*0.114;
      if (Math.abs(d) > 48) changed++;
    }
    if (pixels >= 80 && changed > pixels * (id ? 0.35 : 0.2)) {
      throw Error('解码后的整页影片缺失或改变了前景' + (id ? '对象 ' + id : ''));
    }
    return { pixels, changed };
  };
  const total = count({ x:0, y:0, w:width, h:height });
  return { ...total, objects:boxes.map(b => ({ id:b.id, ...count(b) })) };
}

async function still(poster, layer, width, height) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(await loadImage(poster),0,0,width,height);
  const image = await loadImage(layer);
  if (image.width !== width || image.height !== height) throw Error('保存的前景尺寸已变化');
  ctx.drawImage(image,0,0);
  return canvas.toBuffer('image/jpeg',94);
}

const ff = ['-nostdin','-v','error','-n','-threads','2'];
async function fit(run, dir, file, segment, budget) {
  if (segment.bytes <= budget) return file;
  for (const factor of [0.82,0.61]) {
    const target = path.join(dir,two(segment.page)+'-'+Math.round(100*factor)+'.mp4');
    const rate = Math.floor(budget * 8 * factor / segment.durationMs);
    if (rate < 96) break;
    await run.exec('ffmpeg',[...ff,'-i',file,'-map','0:v:0','-an','-c:v','libx264','-threads','4',
      '-pix_fmt','yuv420p','-preset','fast','-crf','19','-maxrate',rate+'k','-bufsize',rate+'k',
      '-movflags','+faststart','-map_metadata','-1',target],{timeout:360000});
    const meta = await probeVideo(run.exec, target);
    if (meta.audio || ['frames','fps','durationMs','width','height'].some(k => meta[k] !== segment[k])) {
      throw Error('内嵌影片的画幅、帧率或时长已变化');
    }
    if (meta.bytes <= budget) return target;
  }
  throw limit();
}

export async function fullSlideClips(run, zip, nativeSize, matches, segments) {
  if (!segments.length) return [];
  const dir = path.join(run.dir,'embedded'), base = path.join(run.dir,'segments');
  await mkdir(dir);
  const clips = [];
  let room = Math.floor(29.8 * MiB) - nativeSize;
  for (const s of segments) {
    const m = matches[s.page - 1];
    if (!m?.target || m.preserved || m.page !== s.page || s.scene !== m.scene) throw Error('整页影片的目标已变化');
    const { layer } = await checkSegment(base, s);
    const poster = await zip.file(m.part).async('nodebuffer');
    if (sha256(poster) !== m.record.sha256) throw Error('静态稿和视频海报来源不一致');
    const cover = await still(poster,layer,s.width,s.height);
    room -= cover.length;
    if (room < 0) throw limit();
    clips.push({slide:s.page,target:m.target,poster,cover,sourceClipSha256:m.record.clip.sha256,durationMs:s.durationMs});
  }

  const budgets = videoBudgets(segments.map(s=>s.bytes),room);
  for (const [i, s] of segments.entries()) {
    const { file } = await checkSegment(base, s);
    const movie = await fit(run,dir,file,s,budgets[i]);
    const video = await readFile(movie);
    const frame = s.frames-1, atMs = Math.round(frame*1000/s.fps);
    if (s.cues.some(c=>c.at + c.duration > atMs)) throw Error('第 '+s.page+' 页前景入场超出镜头时长');
    const shot = path.join(dir,two(s.page)+'.png');
    await run.exec('ffmpeg',[...ff,'-i',movie,'-vf','select=eq(n\\,'+frame+')','-frames:v','1','-threads','1',shot]);
    if (video.length > budgets[i] || sha256(video) !== sha256(await readFile(movie)) ||
        (movie === file && sha256(video) !== s.sha256)) throw Error('内嵌影片在抽帧时发生变化');
    const matte = await pixels(path.join(base,two(s.page)+'.png'));
    let result;
    try { result = checkForeground(matte,await pixels(shot),s.cues); }
    catch (error) { throw Error('第 '+s.page+' 页'+error.message); }
    clips[i].video = video;
    clips[i].decodedFrame = { frame, atMs, ...result, recompressed:movie!==file };
  }
  await writeJSON(path.join(dir,'verification.json'),clips.map(c => ({
    slide:c.slide,sha256:sha256(c.video),bytes:c.video.length,coverSha256:sha256(c.cover),...c.decodedFrame
  })));
  return clips;
}
