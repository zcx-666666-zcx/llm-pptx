import path from 'node:path';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { sha256 } from './document.js';
import { two, writeJSON } from './run.js';
import { encodeLoop } from './loops.js';
import { driveFor, driveNames } from './mechanics.js';
import { literalCount } from './direction.js';
import { posterSource } from './posters.js';

export async function probeVideo(exec, file) {
  const { stdout } = await exec('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]);
  const data = JSON.parse(stdout);
  const stream = data.streams.find(s => s.codec_type === 'video');
  if (!stream || stream.codec_name !== 'h264' || stream.pix_fmt !== 'yuv420p') throw Error('需要 H.264 / yuv420p 视频');
  const [n, d] = stream.avg_frame_rate.split('/').map(Number);
  return { width: stream.width, height: stream.height, frames: Number(stream.nb_frames),
    fps: n / d, durationMs: Math.round(Number(data.format.duration) * 1000), bytes: Number(data.format.size),
    audio: data.streams.some(s => s.codec_type === 'audio'), codec: stream.codec_name, pixelFormat: stream.pix_fmt };
}

export const encoderArgs = (width, height, fps, crf = 17) => [
  '-nostdin', '-loglevel', 'error', '-n', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', width + 'x' + height,
  '-r', String(fps), '-i', 'pipe:0', '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-threads', '5',
  '-crf', String(crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart'
];

export async function encodeScene(exec, file, scene, { duration = 8, fps = 24, offset = 0 } = {}) {
  if (!Number.isInteger(duration) || duration < 2 || duration > 12 || ![24, 30].includes(fps)) throw Error('动态图片时长或帧率超出范围');
  const { width, height } = scene(offset);
  const frames = duration * fps;
  const samples = new Set();
  async function* rgba() {
    for (let i = 0; i < frames; i++) {
      // Canvas.data() can point to mutable native storage: take an owned
      // snapshot until the stream has accepted it.
      const frame = Buffer.from(scene(offset + i / frames).data());
      if (frame.length !== width * height * 4) throw Error('帧尺寸发生变化');
      if (i % Math.floor(frames / 9) === 0) samples.add(sha256(frame));
      yield frame;
    }
  }
  await exec('ffmpeg', [...encoderArgs(width, height, fps), '-maxrate', '2150k', '-bufsize', '2900k',
    '-g', String(fps * 2), file], { input: rgba(), timeout: 420000 });
  const info = await probeVideo(exec, file);
  if (samples.size < 3 || info.frames !== frames || info.durationMs !== duration * 1000 ||
      info.audio || info.width !== width || info.height !== height || info.bytes > 5 * 1024 * 1024) {
    throw Error('视频参数或动态帧检查失败 ' + JSON.stringify(info));
  }
  return { ...info, sha256: sha256(await readFile(file)), distinctSourceSamples: samples.size };
}

const MiB = 1024 * 1024;
// Keep native timing, XML/zip overhead and newly edited pictures within
// the same 30 MiB package limit enforced on read. Static images and the
// separately encoded 1080p movie never lose resolution to satisfy it.
export function motionBudget(staticBytes) {
  const available = Math.min(28*MiB, 30*MiB - staticBytes - MiB/2);
  if (!Number.isSafeInteger(available) || available < 256*1024) throw Error('静态稿没有足够空间嵌入动图，请压缩原图或选择纯原生动画');
  return available;
}

// A human may have replaced an image with a much larger original.
export function needsRebudget(scenes,staticBytes) {
  const sizes=new Map(scenes.map(s=>[s.loop.sha256,s.loop.bytes]));
  return [...sizes.values()].reduce((a,b)=>a+b,0)>motionBudget(staticBytes);
}

// Measured motion complexity varies by an order of magnitude. Redistribute
// unused space after each scene. Never reserve the whole remainder for one.
export function frameBudget(available, remaining) {
  if (!remaining.length || available < 1) throw Error('动图预算不足，请精简静态稿或分卷');
  const cost = {orbit:6.3, route:0.68, launch:0.45, altitude:2.5, phased:3.1, handoff:3.75,
    laser:4.25, network:1.65, propagation:1.15, plate:0.37, obstruction:2.35, delivery:1.42,
    wind:3.6, gallery:0.4, table:0.35, count:0.62, bars:0.65,
    paired:0.64, agenda:0.91, trend:0.72, share:0.88, funnel:0.6, conveyor:3.1, solar:2.4, circuit:1.7, water:3.0,brew:2.6,
    gears:6.4, belt:3.9, rack:3.7, crank:3.6};
  const units = remaining.map(p => (p.weather ? 4.2 : Object.hasOwn(cost,p.variant) ? cost[p.variant] : 1.1)*(p.duration || 8)/8);
  const portion = units[0]/units.reduce((sum,n)=>sum+n,0);
  return Math.min(12*MiB,Math.floor(available * portion));
}

export async function createFrames(run, pages, sceneProvider, { video = false, loops = false, profile, budget, posters } = {}) {
  const directory = path.join(run.dir, 'scenes');
  await mkdir(directory);
  const list = [];
  for (const page of pages) {
    const id = two(page.id);
    const paint = await sceneProvider(page);
    const previous=posters && !posters.changed?.has(page.id) && posters.records[page.id-1];
    let offset = previous ? previous.phase : page.phase ?? 0.32;
    let scene = paint(offset);
    const file = path.join(directory, id + '.jpg');
    let image = scene.toBuffer('image/jpeg', 94), digest=sha256(image);
    if(previous){
      image=await posters.verify(page.id,image,offset);
      digest=sha256(image);
    }
    // A repeated chart can have an identical poster. Advance the starting
    // instant deterministically so reorder matching never uses a page number.
    for(let retry=0;list.some(s=>s.sha256===digest);retry++) {
      if (previous || retry>=60) throw Error('第 '+page.id+' 页底图与其他页面相同，请为该页选择不同配图');
      offset=(offset+1/120)%1;
      scene=paint(offset);
      image=scene.toBuffer('image/jpeg',94);
      digest=sha256(image);
    }
    await writeFile(file, image, { flag: 'wx', mode: 0o600 });
    const count = page.variant==='count' && literalCount(page.body);
    const record = { page: page.id, scene: page.scene || 'illustration', phase: offset,renderer:previous?.renderer??posterSource,
      ...(driveNames.includes(page.variant) ? {drive:driveFor(page)} : {}),
      ...(page.variant === 'route' ? { flowCount: page.flow.length } : {}),
      ...(page.theme==='warm' ? {theme:'warm',...(page.variant==='route'?{flowLabels:page.flow}:{})} : {}),
      ...(page.series ? {series:page.series} : {}),
      ...(count ? {countLabel: String(count.amount)+(count.more?'+':'')+count.unit} : {}),
      picture: id + '.jpg', sha256: digest, width: scene.width, height: scene.height, duration: page.duration ?? 8 };
    if (video) {
      const movie = id + '.mp4';
      const meta = await encodeScene(run.exec, path.join(directory, movie), paint, { duration: record.duration, offset });
      record.clip = { ...meta, file: movie };
    }
    if (loops) {
      const allowance = budget === undefined ? {} : {maxBytes:frameBudget(budget,pages.slice(list.length))};
      record.loop = await encodeLoop(run.exec, directory, { ...page, phase: offset, duration: record.duration },
        paint, {...profile?.(page),...allowance});
      if (budget !== undefined) budget -= record.loop.bytes;
      if (record.loop.attempts.length>1) {
        const { box, fps }=record.loop;
        run.state.warnings.push(`第 ${page.id} 页动图已按容量调整为 ${box.w}×${box.h}、${fps} 帧/秒，静态稿和视频不受影响`);
      }
    }
    list.push(record);
    await writeJSON(path.join(directory, 'index.json'), { version: 1, scenes: list });
    run.state.scenesCompleted = list.length;
    await run.log();
    const media = [record.clip, record.loop].filter(Boolean).map(item => item.file + ' ' + (item.bytes / 1048576).toFixed(2) + ' MiB');
    process.stderr.write(`${id}  ${record.scene}  ${media.join('  ') || 'poster'}\n`);
  }
  return directory;
}

export async function readClip(dir, record) {
  const clip = record.clip;
  if (!clip || !/^\d{2}\.mp4$/.test(clip.file)) throw Error('缺少有效的场景文件');
  const file = path.resolve(dir, clip.file);
  const info = await stat(file);
  if (!info.isFile() || info.size > 5 * 1024 * 1024 || info.size !== clip.bytes) throw Error('场景视频大小不匹配');
  const video = await readFile(file);
  if (clip.sha256 !== sha256(video)) throw Error('场景视频的指纹发生变化');
  return video;
}
