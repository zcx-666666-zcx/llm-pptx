import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { NS, elements, descendants, loadPackage, readXml, serialize } from '../package.js';
import { applyAnimationPlan, planAnimations } from '../animation.js';
import { embedSceneMedia, firstAutomaticEffects } from '../ambient-media.js';
import { runAnimationWorkflow } from '../codex-workflow.js';
import { sha256 } from './document.js';
import { readJSON, writeJSON } from './run.js';
import { composeSegments } from './preview.js';
import { fullSlideClips } from './film.js';
import { addLoops } from './loops.js';
import { alignedRows,chartText } from './rechart.js';
import { routeLabels } from './reflow.js';
import { mechanismMatches } from './mechanics.js';
import { sceneCue, countMatches } from './direction.js';
import { comparisonMatches,chartKinds } from './comparison.js';

const first = (node, name, ns = NS.p) => descendants(node, ns, name)[0];
const idOf = el => first(el, 'cNvPr')?.getAttribute('id');
const relativePart = (file, target) => target.startsWith('/') ? target.slice(1) : path.posix.join(path.posix.dirname(file), target);
const relsFor = file => path.posix.join(path.posix.dirname(file), '_rels', path.posix.basename(file) + '.rels');

async function relations(zip, file) {
  const part = relsFor(file);
  if (!zip.file(part)) return new Map();
  const doc = await readXml(zip, part);
  return new Map(descendants(doc, NS.rel, 'Relationship').filter(r => r.getAttribute('TargetMode') !== 'External')
    .map(r => [r.getAttribute('Id'), relativePart(file, r.getAttribute('Target'))]));
}

export async function slideFiles(zip) {
  const src = 'ppt/presentation.xml', doc = await readXml(zip, src);
  const rels = await relations(zip, src);
  return descendants(doc, NS.p, 'sldId').map(s => {
    const file = rels.get(s.getAttributeNS(NS.r, 'id'));
    if (!file?.startsWith('ppt/slides/') || !zip.file(file)) throw Error('页序引用异常');
    return file;
  });
}

function safeBackdrop(pic, bounds, size) {
  if (!bounds || bounds.x || bounds.y || bounds.w !== size.width || bounds.h !== size.height) return false;
  const xfrm = first(pic, 'xfrm', NS.a), crop = first(pic, 'srcRect', NS.a);
  if (!xfrm || ['rot', 'flipH', 'flipV'].some(k => ![null, '', '0', 'false'].includes(xfrm.getAttribute(k)))) return false;
  if (crop && ['l','r','t','b'].some(k => Number(crop.getAttribute(k)))) return false;
  const blip = first(pic, 'blip', NS.a);
  if (!blip || elements(blip).some(e => e.localName !== 'extLst') || first(pic, 'videoFile', NS.a)) return false;
  return !first(pic, 'hlinkClick', NS.a) && first(pic, 'prstGeom', NS.a)?.getAttribute('prst') === 'rect';
}

// Do not identify a slide by its original page number. Word-generated
// picture bytes are the anchor even after saving, renaming or reordering.
export async function inspectScenes(bytes, library = { scenes: [] }, { inspectData=false }={}) {
  const plan = await planAnimations(bytes), zip = await loadPackage(bytes), files = await slideFiles(zip);
  const byDigest = new Map();
  for (const record of library.scenes) {
    if (!/^[a-f0-9]{64}$/.test(record.sha256) || byDigest.has(record.sha256)) throw Error('场景图片指纹重复或无效');
    byDigest.set(record.sha256, record);
  }
  const matches = [];
  for (const page of plan.slides) {
    const file = files[page.number - 1];
    const item = { page: page.number, file };
    matches.push(item);
    if (page.hidden || page.hasAnimation) {
      item.preserved = page.hidden ? '隐藏页' : '已有动画';
      continue;
    }
    const doc = await readXml(zip, file), rels = await relations(zip, file);
    const shapes = elements(first(doc, 'spTree')).filter(n => !['nvGrpSpPr','grpSpPr'].includes(n.localName));
    const pic = shapes[0];
    if (pic?.localName === 'pic' && pic.namespaceURI === NS.p) {
      const id = idOf(pic), obj = page.objects.find(o => o.id === id);
      const part = rels.get(first(pic, 'blip', NS.a)?.getAttributeNS(NS.r, 'embed'));
      if (obj?.eligible && part?.startsWith('ppt/media/') && zip.file(part)) {
        const digest = sha256(await zip.file(part).async('nodebuffer'));
        const record = byDigest.get(digest);
        if (record && safeBackdrop(pic, obj.bounds, plan.size)) {
          if (record.flowLabels) {
            const saved=routeLabels(record,page,plan.size)?.map(o=>o.text.trim());
            if(JSON.stringify(saved)!==JSON.stringify(record.flowLabels)){
              item.reason='流程节点或顺序已改变，请用更新后的步骤重建对应插图';
              page.warnings.push(item.reason);
              continue;
            }
          }
          if (!mechanismMatches(record,page.objects,plan.size)) {
            item.reason='已保存页面的机构说明或齿数与原传动示意不符，已保留静态底图。请先核对文稿并重新生成这一页';
            page.warnings.push(item.reason);
            continue;
          }
          if (record.scene==='word-count' && !countMatches(record,page.objects,plan.size)) {
            item.reason='计数文字与原标记不一致。请核对数量和单位，更新 Word 后重新生成该图';
            page.warnings.push(item.reason);
            continue;
          }
          if (chartKinds.some(k=>record.scene==='word-'+k)) {
            const tables=shapes.filter(n=>n.localName==='graphicFrame' && first(n,'tbl',NS.a));
            const table=tables.length===1 && tables[0];
            const box=table && page.objects.find(o=>o.id===idOf(table))?.bounds;
            const rows=table && descendants(table,NS.a,'tr').map(row=>descendants(row,NS.a,'tc')
              .map(cell=>descendants(cell,NS.a,'t').map(t=>t.textContent).join('')));
            if (!alignedRows(table,box)) {
              item.reason='表格行高、合并方式或数量与原布局不符，已停用该图表动画';
              page.warnings.push(item.reason);
              continue;
            }
            if (!comparisonMatches(record,rows,box,plan.size)) {
              if(inspectData)item.changedTable={part,record,rows,box};
              item.reason='表格数值、顺序或位置已改变，或行名及单位已更新。旧图可能不再匹配。仅修改数据可尝试 refresh，其他修改请更新 Word 后重建该页';
              page.warnings.push(item.reason);
              continue;
            }
            if(record.series?.kind){
              try{ chartText(record.series.kind,record.series,rows,page.objects); }
              catch(error){item.reason=error.message;page.warnings.push(item.reason);continue;}
            }
            // The reader uses the saved cells, never stale values from a recipe.
            item.table = { id:idOf(table), rows };
          }
          Object.assign(item, { target: id, part, scene: record.scene, record });
        }
      }
    }
    if (!item.target && byDigest.size) page.warnings.push('底图已替换、裁切、移动或不属于这套场景，保留当前画面，仅编排原生对象');
  }
  return { plan, matches };
}

export function directPlan(plan, matches, timing) {
  const next = structuredClone(plan);
  next.version = 2;
  next.origin = 'story';
  for (const page of next.slides) {
    const match = matches[page.number - 1];
    page.background = [];
    page.steps = [];
    if (page.hidden || page.hasAnimation) continue;
    page.policy = 'auto';
    page.parallelGroup = true;
    page.transitionDuration = 570;
    const items = page.objects.filter(o => o.eligible && o.id !== match.target &&
      !(o.type === 'pic' && o.bounds.w >= next.size.width * 0.98 && o.bounds.h >= next.size.height * 0.98));
    const cues = items.map((obj, index) => {
      const custom = timing?.(match.scene, obj, index, items)
        ?? sceneCue(match, obj, index, next.size);
      const [at, effect, duration] = custom || [Math.min(1600, 100 + index * 265), obj.type === 'pic' ? 'fade' : index ? 'rise' : 'wipe', 690];
      return { at, effect, duration, obj };
    }).sort((a, b) => a.at - b.at);
    let previous = 0;
    for (const [i, { at, effect, duration, obj }] of cues.entries()) {
      page.steps.push({ id: `s${page.number}-o${obj.id}`, targets: [obj.id], effect, duration,
        trigger: i ? 'withPrev' : 'auto', delay: at - previous, direction: 'left',
        label: (obj.text || obj.name).slice(0, 132) });
      previous = at;
    }
  }
  return next;
}

// A full-page movie already includes all the generated entrance cues.
// In WPS a second, invisible entrance track consumes a forward key, and
// a slide-level fade can show an empty video surface. Start from the saved
// file. Leave the separately delivered native deck and its plan untouched.
export async function movieFoundation(input, plan, segments) {
  const base = structuredClone(plan);
  for (const {page} of segments) {
    const slide = base.slides[page-1];
    if (slide?.number!==page || slide.hidden || slide.hasAnimation || slide.policy!=='auto')
      throw Error('整页影片须保留原有动画、隐藏页和未匹配的页面');
    slide.steps=[];
    slide.background=[];
    slide.transition='none';
    slide.policy='skip';
  }
  return (await applyAnimationPlan(input,base)).buffer;
}

export async function verifyFilm(native, film, clips, records) {
  const a = await loadPackage(native), b = await loadPackage(film);
  const files = await slideFiles(a);
  if (JSON.stringify(files) !== JSON.stringify(await slideFiles(b))) throw Error('媒体合成改变了页序');
  const touched = new Set(['[Content_Types].xml']);
  const ids = new Set();
  for (const record of records) {
    const file = files[record.slide - 1], clip = clips.find(c => c.slide === record.slide);
    if (!clip || ids.has(record.slide)) throw Error('片段与页码不唯一');
    ids.add(record.slide);
    const before = await readXml(a, file), after = await readXml(b, file);
    const oldRels = await relations(a, file), rels = await relations(b, file);
    for (const [id, value] of oldRels) if (rels.get(id) !== value) throw Error('原始关系被改变');
    const tree = first(after, 'spTree'), objects = elements(tree);
    const i = objects.findIndex(el => el.localName === 'pic' && idOf(el) === record.mediaObject);
    const anchor = objects.find(el => el.localName === 'pic' && idOf(el) === clip.target);
    if (i < 1 || !anchor || objects.slice(i+1).some(o => o.localName !== 'extLst') ||
        objects.slice(0,i).some(o => o.localName === 'extLst') ||
        serialize(first(objects[i],'spPr')) !== serialize(first(anchor,'spPr'))) throw Error('整页媒体层级或位置不正确');
    const movie = objects[i];
    const fileRef = first(movie, 'videoFile', NS.a)?.getAttributeNS(NS.r, 'link');
    const embedRef = first(movie, 'media', 'http://schemas.microsoft.com/office/powerpoint/2010/main')?.getAttributeNS(NS.r, 'embed');
    const poster = rels.get(first(movie, 'blip', NS.a)?.getAttributeNS(NS.r, 'embed'));
    if (record.composition !== 'full-slide' || clip.target !== record.sourcePicture ||
        record.sourceClipSha256 !== clip.sourceClipSha256 || record.sha256 !== sha256(clip.video) ||
        record.sha256 === record.sourceClipSha256 || record.coverSha256 !== sha256(clip.cover) ||
        rels.get(fileRef) !== record.videoPart || rels.get(embedRef) !== record.videoPart ||
        poster !== record.coverPart || !b.file(record.videoPart) || !b.file(poster) ||
        !(await b.file(record.videoPart).async('nodebuffer')).equals(clip.video) ||
        !(await b.file(poster).async('nodebuffer')).equals(clip.cover)) throw Error('媒体或海报关系无效');
    tree.removeChild(movie);
    if (serialize(first(after, 'cSld')) !== serialize(first(before, 'cSld'))) throw Error('媒体合成改变了原始对象');
    const timing = first(after, 'timing');
    const root = timing && descendants(timing, NS.p, 'cTn').find(n=>n.getAttribute('nodeType')==='tmRoot');
    const list = root && first(root, 'childTnLst');
    const media = list && elements(list).find(n=>n.localName==='video' && first(n,'spTgt')?.getAttribute('spid')===record.mediaObject);
    if (!media || first(media, 'cMediaNode')?.getAttribute('showWhenStopped') !== '1' ||
        first(media, 'cTn').getAttribute('dur') !== String(clip.durationMs) ||
        first(media, 'cTn').getAttribute('repeatCount') !== 'indefinite' ||
        first(media, 'cond')?.getAttribute('delay') !== '0') throw Error('缺少进页播放或循环声明');
    const timeIds = descendants(after, NS.p, 'cTn').map(n => n.getAttribute('id'));
    if (new Set(timeIds).size !== timeIds.length) throw Error('时间轴节点重复');
    const parallel = firstAutomaticEffects(list);
    const play = parallel && elements(parallel)[0];
    const effect = play && first(play,'cTn');
    const cmd = play && first(play,'cmd');
    if (effect?.getAttribute('presetClass')!=='mediacall' || effect.getAttribute('nodeType')!=='withEffect' ||
        first(effect,'cond')?.getAttribute('delay')!=='0' || cmd?.getAttribute('type')!=='call' ||
        cmd.getAttribute('cmd')!=='playFrom(0.0)' || first(cmd,'spTgt')?.getAttribute('spid')!==record.mediaObject ||
        first(cmd,'cTn')?.getAttribute('dur')!=='1') throw Error('整页影片的进页播放命令缺失或不在首组');
    parallel.removeChild(play);
    list.removeChild(media);
    const original = first(before,'timing');
    if (original ? serialize(original)!==serialize(timing)
      : elements(parallel).length || descendants(timing,NS.p,'spTgt').length) throw Error('媒体合成改变了原生时间轴');
    if (descendants(after, NS.p, 'transition').some(t => t.hasAttribute('advTm') || t.getAttribute('advClick') !== '1')) throw Error('发现自动翻页');
    touched.add(file);
    touched.add(relsFor(file));
  }
  if (ids.size !== clips.length) throw Error('媒体页不完整');
  for (const [name, entry] of Object.entries(a.files)) if (!entry.dir && !touched.has(name)) {
    if (!b.file(name) || !(await b.file(name).async('nodebuffer')).equals(await entry.async('nodebuffer'))) throw Error('无关部件被修改 ' + name);
  }
  return { passed: true, orderAndObjectsPreserved: true, mediaHashesAndTargetsVerified: true,
    fullFrameVerified: true, nativeTimingPreserved: true, manualAdvance: true, clips: clips.length };
}

export async function animateStory(run, input, sceneDir, { timing, mode = 'auto', fingerprint } = {}) {
  if (!['auto', 'native', 'video', 'loops'].includes(mode)) throw Error('未知的动画输出类型');
  const bytes = await readFile(input);
  if (fingerprint && sha256(bytes) !== fingerprint) throw Error('渲染场景时源文件发生了变化，请确认已保存最新文稿后再生成');
  const library = sceneDir ? await readJSON(path.join(sceneDir, 'index.json')) : { scenes: [] };
  if (mode === 'auto') mode = library.scenes.some(s => s.loop) ? 'loops'
    : library.scenes.some(s => s.clip) ? 'video' : 'native';
  const key = mode === 'loops' ? 'loop' : 'clip';
  if (mode !== 'native' && (!library.scenes.length || library.scenes.some(s => !s[key]))) throw Error('场景库内的动态素材不完整');
  const { plan, matches } = await inspectScenes(bytes, library);
  const edited = directPlan(plan, matches, timing);
  await writeJSON(path.join(run.dir, 'source-plan.json'), plan);
  await writeJSON(path.join(run.dir, 'bindings.json'), matches);
  const native = await runAnimationWorkflow({ input, plan: edited, outputRoot: run.dir, lease: run.lease });
  if (native.report.sourceSha256 !== sha256(bytes)) throw Error('生成期间源文件发生了变化，请保存后重新编排');
  const nativeBytes = await readFile(native.animatedPath);
  const composed = mode === 'video' ? await composeSegments(run, sceneDir, {
    static:native.staticPath, matches, plan:edited, sourceSha256:native.report.sourceSha256
  }) : undefined;
  const base = composed?.length ? await movieFoundation(bytes,edited,composed) : nativeBytes;
  const clips = composed?.length
    ? await fullSlideClips(run, await loadPackage(bytes), base.length, matches, composed) : [];
  const film = mode === 'loops' ? await addLoops(nativeBytes, matches, plan.size, sceneDir)
    : clips.length ? await embedSceneMedia(base, clips) : null;
  const pathToFilm = film ? path.join(run.dir, 'story.pptx') : native.animatedPath;
  const structural = film?.structural || (film ? await verifyFilm(base, film.buffer, clips, film.report.media) : native.report.structuralValidation);
  if (clips.length) structural.movieOnlyPages = clips.map(c=>c.slide);
  if (film) await writeFile(pathToFilm, film.buffer, { flag: 'wx', mode: 0o600 });
  const report = { static: native.staticPath, animated: native.animatedPath, film: pathToFilm, structural,
    sourceSha256: sha256(bytes), finalSha256: sha256(film?.buffer || nativeBytes),
    mode: film ? mode : 'native', warnings: native.report.warnings, preserved: matches.filter(m => m.preserved),
    media: film?.media || film?.report?.media || [],
    actualPlayback: { genoffice: 'unverified', wps: 'unverified', powerPoint: 'unverified' } };
  await writeJSON(path.join(run.dir, 'film-verification.json'), report);
  return { ...report, native, matches, plan: edited, composed };
}
