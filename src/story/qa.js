import { constants } from 'node:fs';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { packageSnapshot } from './snapshot.js';
import { writeJSON, two } from './run.js';
import { sha256 } from './document.js';
import { GifReader } from 'omggif';
import { loadPackage } from '../package.js';

export async function inspectDeck(run, file, name, count, { render = true } = {}) {
  const directory = path.join(run.dir, 'qa', name);
  await mkdir(directory, { recursive: true });
  const read = await run.office(['slides', 'read', file, '--full']);
  await writeJSON(path.join(directory, 'read.json'), read);
  if (read.detail.pages.length !== count) throw Error('GenOffice 回读页数不符');
  const audit = await run.office(['slides', 'audit', file]);
  await writeJSON(path.join(directory, 'audit.json'), audit);
  if (audit.detail.counts.error) throw Error(`${name} 中有 ${audit.detail.counts.error} 处版面错误，详见 ${directory}`);
  let files = [], grid;
  if (render) {
    const shots = path.join(directory, 'shots');
    const preview = await run.office(['render', file, '--out', shots, '--grid', '--scale', '1.5',
      '--cols', String(Math.min(count, 3)), '--tile', '450'], { timeout: 480000 });
    await writeJSON(path.join(directory, 'render.json'), preview);
    files = preview.detail.files.map(s => s.path);
    if (files.length !== count) throw Error('GenOffice 没有渲染全部页面');
    grid = path.join(shots, path.basename(file, path.extname(file)) + '-grid.png');
  }
  return { file, directory, count, files, grid, issues: audit.detail.issues, counts: audit.detail.counts,
    visualReview: 'pending', actualPlayback: 'unverified' };
}

async function rgb(file) {
  const image = await loadImage(await readFile(file));
  const c = createCanvas(image.width, image.height).getContext('2d');
  c.drawImage(image, 0, 0);
  return c.getImageData(0, 0, image.width, image.height);
}

// Audit applications treat a transparent motion rectangle as an opaque
// picture. Measure *actual* changes over foreground glyphs as well as the
// full page. Keep all original warnings; this is not a playback assertion.
export async function compareRenders(a, b, plan) {
  if (a.files.length !== b.files.length || a.files.length !== plan.slides.length) throw Error('渲染页数不一致');
  const pages = [];
  for (const [i, p] of plan.slides.entries()) {
    const from = await rgb(a.files[i]), to = await rgb(b.files[i]);
    const { width, height } = from;
    if (width !== to.width || height !== to.height) throw Error('渲染尺寸不匹配');
    let sum = 0, large = 0;
    const diff = offset => Math.max(...[0, 1, 2].map(k => Math.abs(from.data[offset+k] - to.data[offset+k])));
    for (let k = 0; k < from.data.length; k += 4) {
      const d = Math.max(Math.abs(from.data[k] - to.data[k]), Math.abs(from.data[k+1] - to.data[k+1]),
        Math.abs(from.data[k+2] - to.data[k+2]));
      sum += d;
      if (d > 48) large++;
    }
    const texts = [];
    for (const o of p.objects.filter(o => o.text && o.bounds)) {
      const box = o.bounds, sx = width / plan.size.width, sy = height / plan.size.height;
      let changed = 0;
      for (let y = Math.max(0, Math.floor(sy * box.y)); y < Math.min(height, sy * (box.y + box.h)); y++) {
        for (let x = Math.max(0, Math.floor(sx * box.x)); x < Math.min(width, sx * (box.x + box.w)); x++) {
          if (diff(4 * (y * width + x)) > 48) changed++;
        }
      }
      texts.push({ id: o.id, changed });
    }
    pages.push({ page: i + 1, averageMaxChannelDelta: sum / (width * height),
      fractionOver48: large / (width * height), textBoxes: texts });
  }
  return pages;
}

export async function verifyEdit(run, input, label = 'edit') {
  const dir = path.join(run.dir, 'qa', label);
  await mkdir(dir, { recursive: true });
  const copy = path.join(dir, 'original-copy.pptx'), saved = path.join(dir, 'edited-copy.pptx');
  await copyFile(input, copy, constants.COPYFILE_EXCL);
  const before = await readFile(copy);
  const read = await run.office(['slides', 'read', copy, '--full']);
  const index = read.detail.pages.findIndex(p => p.elements.some(e => e.type === 'text' && e.text));
  if (index < 0) throw Error('独立编辑测试找不到可编辑文字');
  const target = read.detail.pages[index].elements.filter(e => e.type === 'text' && e.text).at(-1);
  const text = '编辑回读核验';
  const ops = [{ op: 'setText', target: { slide: index, el: target.id }, paragraphs: [{ runs: [{ text }] }] }];
  const opsFile = path.join(dir, 'ops.json');
  await writeJSON(opsFile, ops);
  const result = await run.office(['slides', 'apply', copy, '--ops', opsFile, '--out', saved]);
  await writeJSON(path.join(dir, 'apply.json'), result);
  const after = await readFile(saved);
  const reopened = await run.office(['slides', 'read', saved, '--full']);
  await writeJSON(path.join(dir, 'reopened.json'), reopened);
  const present = reopened.detail.pages[index].elements.some(e => e.type === 'text' && e.text === text);
  if (!present || before.equals(after) || !(await readFile(input)).equals(before) || !(await readFile(copy)).equals(before)) {
    throw Error('副本回读验证失败');
  }
  const old = await packageSnapshot(before), changed = await packageSnapshot(after);
  const sameMedia = JSON.stringify(Object.values(old.media).sort()) === JSON.stringify(Object.values(changed.media).sort());
  const evidence = { input, saved, sourceSha256: sha256(before), savedSha256: sha256(after), page: index + 1,
    original: target.text, replacement: text, readback: present, originalUnmodified: true, sameMedia,
    pageStructureUnchanged: JSON.stringify(old.pages) === JSON.stringify(changed.pages),
    tool: 'GenOffice CLI read → apply --out → separate read', guiPlayback: 'unverified' };
  await writeJSON(path.join(dir, 'edit-verification.json'), evidence);
  return evidence;
}

// Recompose snapshots of the actual embedded GIF (cumulative disposal=1)
// beneath the saved foreground. This is a pixel test, never a claim about
// the timing engine or the playback support of any Office application.
export async function sampleComposites({poster,overlay,loop}) {
  const reader=new GifReader(loop);
  const {width,height}=reader;
  if (!width || width>1920 || !height || height>1080 || reader.numFrames()>360) throw Error('抽样动图尺寸或帧数异常');
  const screen=createCanvas(width,height), move=screen.getContext('2d');
  const data=move.createImageData(width,height);
  const background=await loadImage(poster), foreground=await loadImage(overlay);
  const samples=[],digest=new Set();
  const wanted=[0.107,0.447,0.783].map(t=>Math.floor(reader.numFrames()*t));
  let first, maxChanged=0, ms=0;
  for(let i=0;i<reader.numFrames();i++){
    reader.decodeAndBlitFrameRGBA(i,data.data);
    if (wanted.includes(i)){
      move.putImageData(data,0,0);
      const shot=createCanvas(448,252), ctx=shot.getContext('2d');
      ctx.imageSmoothingQuality='high';
      for (const image of [background,screen,foreground]) ctx.drawImage(image,0,0,448,252);
      const pixels=shot.data();
      digest.add(sha256(pixels));
      if (!first) first=Buffer.from(pixels);
      let changed=0;
      for(let k=0;k<pixels.length;k+=4) {
        if (Math.abs(pixels[k]-first[k])>16 || Math.abs(pixels[k+1]-first[k+1])>16 || Math.abs(pixels[k+2]-first[k+2])>16) changed++;
      }
      maxChanged=Math.max(changed,maxChanged);
      samples.push({frame:i,ms,changed,shot});
    }
    ms+=reader.frameInfo(i).delay*10;
  }
  return {samples,maxChanged,distinct:digest.size};
}

export async function motionSheets(directory,deck,segments=path.join(directory,'segments')) {
  const pptx=await readFile(deck.film);
  if (deck.finalSha256!==sha256(pptx)) throw Error('动稿在抽帧前发生了变化');
  const zip=await loadPackage(pptx), pages=[], sheets=[], warnings=[];
  const matches=new Map(deck.matches.map(m=>[m.page,m]));
  const dir=path.join(directory,'qa','sampled');
  await mkdir(dir,{recursive:true});
  const pageSize=6;
  for(let k=0;k<deck.media.length;k+=pageSize){
    const group=deck.media.slice(k,k+pageSize);
    const canvas=createCanvas(1376,group.length*291+10),ctx=canvas.getContext('2d');
    ctx.fillStyle='#071120';ctx.fillRect(0,0,canvas.width,canvas.height);
    for(const [i,item] of group.entries()){
      const match=matches.get(item.page);
      const raw=await zip.file(item.part).async('nodebuffer');
      const poster=await zip.file(match.part).async('nodebuffer');
      if (sha256(raw)!==item.sha256 || sha256(poster)!==match.record.sha256) throw Error('抽样媒体不匹配');
      const overlay=await readFile(path.join(segments,two(item.page)+'.png'));
      const {samples,maxChanged,distinct}=await sampleComposites({poster,overlay,loop:raw});
      for (const [j,{shot,ms}] of samples.entries()) {
        const x=8+j*456, y=291*i;
        ctx.drawImage(shot,x,y+34);
        ctx.font='bold 15px sans-serif';ctx.fillStyle='#F8CAA0';
        ctx.fillText(two(item.page)+'    '+(ms/1000).toFixed(2)+' s',x+4,y+25);
      }
      if(distinct<2 || maxChanged<9) warnings.push(`第 ${item.page} 页在前景合成后的三个抽帧时刻变化较小，请检查是否有物体挡住动效`);
      pages.push({page:item.page,scene:match.scene,distinct,maxChanged,frames:samples.map(({shot,...values})=>values)});
    }
    const file=path.join(dir,'motion-'+two(sheets.length+1)+'.jpg');
    await writeFile(file,canvas.toBuffer('image/jpeg',92),{flag:'wx',mode:0o600});
    sheets.push(file);
  }
  const report=path.join(dir,'proof.json');
  await writeJSON(report,{kind:'embedded GIF and saved foreground at rest; not client playback',
    fingerprint:deck.finalSha256,sheets,pages,warnings});
  return {report,sheets,warnings};
}
