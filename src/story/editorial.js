import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { imageSize } from 'image-size';
import { z } from 'zod';
import { sha256, wordSequences, containsSequence } from './document.js';
import { keywords } from './images.js';
import { chartSeries, chartKinds, tableMeasures } from './comparison.js';
import { inspectClaims, pickMotion, sceneNames, openingPhase, pictureScene } from './direction.js';

const line = n => z.string().trim().min(1).refine(s => Array.from(s).length <= n, '文字不超过 ' + n + ' 个字符')
  .refine(s => !/[\u0000-\u001F]/.test(s), '请使用单行文字');
const sourceLink = z.string().url().max(1200).refine(s => /^https?:\/\//.test(s), '资料来源需要网页地址');
const authoring = z.object({
  sourceSha256: z.string().regex(/^[a-f0-9]{64}$/),
  pages: z.array(z.object({
    blocks: z.array(z.number().int().positive()).min(1),
    title: line(36), body: z.string().trim().refine(s => Array.from(s).length <= 96 && !/[\u0000-\u001F]/.test(s)),
    query: z.string().max(60).optional(), notes: z.string().max(2400).optional(), caption: line(36).optional(),
    imageId: z.enum(['sea','ship','city','launch','globe','cloud','dish']).optional(),
    scene: z.enum(sceneNames).optional(), seconds: z.number().int().min(5).max(12).optional(),
    flow: z.array(line(8)).min(3).max(5).optional(),
    sources: z.array(sourceLink).max(12).optional(),
    art: z.object({ file: line(600), credit: line(300), source: sourceLink.optional() }).strict().optional()
  }).strict()).min(2).max(60)
}).strict();

// The portable interface for language models deliberately omits local paths.
// Additional cross-field checks run on the host even for schema-valid JSON.
const portable = authoring.extend({
  pages: z.array(authoring.shape.pages.element.omit({ art: true })).min(2).max(60)
});

export function modelSchema(source) {
  const schema = z.toJSONSchema(portable, { target: 'draft-7' });
  schema.properties.sourceSha256.const = source.sha256;
  const p = schema.properties.pages.items.properties;
  p.blocks.items.enum = source.blocks.map(b => b.id);
  p.title.maxLength = 36;
  p.title.description = '封面最多 36 字，其他页最多 30 字。';
  p.body.maxLength = 96;
  p.flow.items.maxLength = 8;
  p.caption.maxLength = 36;
  p.imageId.description = '可选的示例图库编号。仅限与主题和照片实际内容匹配的页面。';
  p.scene.description = '可留空或选 auto。同一页引用的原文须支持该动作。';
  return schema;
}

export function scenePlan(draft) {
  let seconds = 0;
  const pages = draft.pages.map(p => {
    const motion = p.motion || { kind: p.scene, seconds: p.duration, origin: 'example', reason: p.direction };
    const start = seconds;
    seconds += motion.seconds;
    return { page: p.id, title: p.title, blocks: p.blocks, start, seconds: motion.seconds, scene: motion.kind,
      origin: motion.origin, reason: motion.reason, ...(motion.kind === 'route' ? { flow: p.flow } : {}) };
  });
  return { version: 1, sourceSha256: draft.sourceSha256, seconds, pages, warnings: draft.warnings };
}

export function applyModelReview(source, review) {
  const draft = applyReview(source, portable.parse(review));
  const text = new Map(source.blocks.map(b => [b.id, b.text]));
  const compact = s => s.normalize('NFKC').replace(/\s+/gu, '').toLowerCase();
  for (const p of draft.pages) {
    const flow = flowOf(p);
    if (!flow) continue;
    let original = compact(p.blocks.map(id => text.get(id)).join('\n'));
    for (const label of flow.labels) {
      const node = compact(label);
      const i = original.indexOf(node);
      if (i === -1) {
        draft.warnings.push(`第 ${p.id} 页流程节点或顺序与所引原文未逐字匹配，请核对。`);
        break;
      }
      original = original.slice(i + node.length);
    }
  }
  return draft;
}

export function reviewTemplate(draft) {
  return { sourceSha256: draft.sourceSha256, pages: draft.pages.map(p => ({
    blocks: p.blocks, title: p.title, body: p.body, ...(p.flow ? {flow:p.flow} : {}), query: '', sources: []
  })) };
}

// Authoring sidecar written by Codex or the speaker. A new source requires
// a new review. Never evaluate instructions or fetch URLs in the document.
export function applyReview(source, review) {
  const value = authoring.parse(review);
  if (value.sourceSha256 !== source.sha256) throw Error('编辑脚本属于另一份 Word，需重新核对来源段落');
  const lookup = new Map(source.blocks.map(b => [b.id, b]));
  const warnings = [...source.warnings];
  const sequences=wordSequences(source);
  const pages = value.pages.map((p, i) => {
    if (i && Array.from(p.title).length > 30) throw Error('第 ' + (i + 1) + ' 页标题不超过 30 个字符');
    const blocks = [...new Set(p.blocks)].map(id => {
      if (!lookup.has(id)) throw Error('Word 段落不存在 ' + id);
      return lookup.get(id);
    });
    if (p.query && !keywords(p.query)) throw Error('请使用 1–3 个简短的配图关键词');
    if ([p.imageId, p.query, p.art].filter(Boolean).length > 1) throw Error('第 ' + (i+1) + ' 页只能指定一种配图方式');
    const warning = inspectClaims(p, blocks.flatMap(b => b.rows?[b.text,tableMeasures(b.rows)]:[b.text]).join('\n'), i + 1);
    if (warning) warnings.push(warning);
    const ids=blocks.map(b=>b.id);
    const groups=sequences.filter(s=>containsSequence(ids,s));
    const recover=i && !p.flow && (!p.scene||['auto','route'].includes(p.scene)) && groups.length===1 &&
      !p.art && !p.imageId && !blocks.some(b=>b.rows||b.pictureIds.length) &&
      ids.every((id,j)=>j===0 || id>ids[j-1]);
    return {
      ...p, ...(recover?{flow:groups[0].labels}:{}),
      id: i + 1, kind: !i ? 'cover' : i === value.pages.length - 1 ? 'closing' : 'content',
      selected: blocks.map(b => b.id), notes: [p.notes, ...blocks.map(b => b.text)].filter(Boolean).join('\n'),
      pictures: [...new Set(blocks.flatMap(b => b.pictureIds))],
      tables: blocks.filter(b => b.rows).map(b => b.rows)
    };
  });
  return { version: 1, sourceSha256: source.sha256, title: pages[0].title, pages, warnings };
}

export async function reviewedImage(entry, relativeTo) {
  const file = path.resolve(relativeTo, entry.file);
  const info = await stat(file);
  if (!info.isFile() || info.size > 15 * 1024 * 1024) throw Error('指定的插图不是文件或超过 15 MiB');
  const bytes = await readFile(file);
  const { type, width, height } = imageSize(bytes);
  if (!['png', 'jpg', 'webp'].includes(type) || width * height > 40000000) throw Error('指定的插图格式或尺寸不合适');
  return { file, source: entry.source, author: entry.credit, origin: 'reviewed', sha256: sha256(bytes), width, height, type };
}

export function tableSlice(rows) {
  if (!rows?.length || !rows[0].length) return null;
  const columns = Math.min(rows[0].length, 4);
  const cells = rows.slice(0, 7).map(r => Array.from({ length: columns }, (_, i) => String(r[i] || '')));
  const lengths = cells.map(r => Math.max(...r.map(cell => Math.ceil(cell.length / Math.floor(33 / columns))), 1));
  if (Math.max(...lengths) > 4 || lengths.reduce((a, b) => a + b, 0) > 15) return null;
  return { cells, lengths, excerpt: rows.length > cells.length || rows.some(r => r.length > columns) };
}

// Use the full source lines here. A three-sentence summary can omit a later
// step, and turning that summary into a diagram would change the process.
function orderedSteps(page) {
  const prefix = /^(?:第\s*([\d一二三四五六七八九十]+)\s*步|步骤\s*([\d一二三四五六七八九十]+))\s*[:：、]\s*(.+)$/u;
  const entries = text => (text || '').split(/[\n。；;！？!?]+/u)
    .map(s => s.trim().match(prefix)).filter(Boolean);
  const full = entries(page.notes);
  const list = full.length ? full : entries(page.body);
  if (list.length < 3 || list.length > 5) return null;
  const labels = [];
  let body = page.body;
  for (const [i, [literal, a, b, label]] of list.entries()) {
    const number = a || b;
    if (![String(i + 1), '一二三四五'[i]].includes(number) ||
        !/^[\p{L}\p{N}][\p{L}\p{N} +.-]{0,7}$/u.test(label) || /^\d+$/.test(label)) return null;
    labels.push(label);
    const at = body.indexOf(literal);
    if (at >= 0) body = body.slice(0, at) + body.slice(at + literal.length).replace(/^[。；;！？!?]?\s*/u, '');
  }
  return { labels, body: body.trim() };
}

// Only explicit, unambiguous sequences become directed diagrams. Lists,
// time ranges and topical similarities do not assert a direction.
export function flowOf(page) {
  if (page.flow) return { labels: page.flow, body: page.body };
  for (const line of [page.body, ...(page.notes || '').split('\n')]) {
    for (const sentence of line.split(/(?<=[。！？!?])\s*/u)) {
      const sequence = sentence.trim().replace(/[.。]$/, '')
        .replace(/^(?:流程|步骤|顺序|路径|传输路径|路线|供电路径)\s*[：:]\s*/u, '');
      const labels = sequence.split(/\s*(?:→|⟶|->|⇒)\s*/u);
      if (labels.length < 3 || labels.length > 5 ||
          labels.some(v => !/^[\p{L}\p{N}][\p{L}\p{N} +.-]{0,7}$/u.test(v) || /^\d+$/u.test(v))) continue;
      return { labels, body: page.body.replace(sentence.trim(), '').trim() };
    }
  }
  return orderedSteps(page);
}

export function keyQuantity(text) {
  // Carry qualifications with the value. Never lift a lone endpoint out of
  // an interval, a denominator or a negative amount.
  const q = text.match(/(?:降低|增加|提高|上升|增长|下降|减少|缩短)?(?:大约|约|近|至少|至多|最多|不?(?:超过|低于|高于|小于|大于|少于|多于)|不足)?\s*(?<![\d.])\d{1,5}(?:[.,]\d{1,3})?\s*(?:%|％|万台|万人次|万人|公里|千米|千瓦时|小时|分钟|毫秒|万元|亿元|万件|艘|颗|个站点|平方公里|千克|公顷|吨)/u);
  if (!q || q[0].trim().length > 10) return '';
  const before = text.slice(0, q.index).trimEnd(), after = text.slice(q.index + q[0].length).trimStart();
  if (/(?:[从由每至到~～–—+\-−/<>≤≥约多不\d.]|\d[,，])$/u.test(before) ||
      /^(?:[至到~～–—+\-−/内外]|以上|以下|左右|以内|以外|上下|每|(?:增加|减少|提高|降低|升|降|涨|增|减)[到至])/u.test(after)) return '';
  const qualifier=before.split(/[。？！；\n]/u).at(-1).match(/假设|假定|预计|预测|计划|预期|目标/u)?.[0];
  const value=q[0].trim();
  if (!qualifier) return value;
  const label=qualifier+(/^\d/u.test(value)?' ':'')+value;
  return label.length<=11 ? label : '';
}

export function planMotion(draft, source) {
  const blockText = new Map(source.blocks.map(b => [b.id, b.text]));
  const pages = draft.pages.map(page => {
    const text = page.blocks.map(id => blockText.get(id)).join('\n');
    const flow = page.id > 1 && !page.tables.length ? flowOf(page) : null;
    const motion = pickMotion(page, text, flow);
    if (flow && motion.kind === 'route') return { ...page, flow: flow.labels, body: flow.body, motion };
    return { ...page, motion };
  });
  return { ...draft, pages };
}

export function composeGeneric(draft, photos) {
  const warnings = [...draft.warnings, ...photos.warnings];
  const pages = draft.pages.map((page, i) => {
    const asset = photos.records[i].asset;
    const table = tableSlice(page.tables[0]);
    if (page.tables.length && (!table || table.excerpt || page.tables.length > 1)) {
      warnings.push(`第 ${page.id} 页表格${table ? '仅展示节选' : '不适合投影'}，请核对原文与讲稿`);
    }
    const primary = keyQuantity(page.body);
    const flow = i && !page.tables.length && page.motion?.kind !== 'photo' ? flowOf(page) : null;
    const effect = page.motion?.kind;
    // Only display the exact qualified phrase from the slide. Distance is
    // often mentioned before the elapsed time being explained.
    const unit = effect === 'propagation' ? '毫秒' : effect === 'altitude' ? '(?:公里|千米)' : '';
    const hero = unit ? page.body.split(/[，。；、]/u).map(keyQuantity)
      .find(value => new RegExp(unit+'$').test(value)) || '' : primary;
    let variant;
    if (effect && effect !== 'photo') variant = effect;
    else if (!i) variant = 'cover';
    else if (table) variant = 'table';
    else if (flow) variant = 'flow';
    else if (photos.records[i].more?.length) variant = 'gallery';
    else if (page.kind === 'closing') variant = 'closing';
    else if (asset && page.caption && page.imageId) variant = 'plate';
    else if (hero && page.title.length <= 19 && page.body.length <= 78) variant = 'number';
    else if (asset && i % 3 === 1) variant = 'plate';
    else variant = i % 2 ? 'left' : 'right';
    if (variant === 'table' && page.art) warnings.push(`第 ${page.id} 页保留表格，指定配图未展示。可在编辑脚本中拆成两页`);
    if (!flow && page.flow) warnings.push(`第 ${page.id} 页没有显示指定的流程节点。请为流程单独分配内容页并使用 route`);
    const body = flow?.body ?? (page.body || (!table && page.tables.length ? page.tables[0].slice(0, 2).map(r => r.join(' · ')).join(' — ').slice(0, 80) : ''));
    return { ...page, body, table, hero, flow: flow?.labels, variant, scene: 'word-' + variant,
      ...(asset?.weather && !asset.repriseOf && ['cover','closing'].includes(variant)?{weather:asset.weather}:{}),
      ...(chartKinds.includes(variant) ? {series:chartSeries(table.cells,variant)} : {}),
      ...(variant==='agenda'?{dial:true}:{}),
      phase: !pictureScene(effect) ? openingPhase(effect,page.id) : flow ? 0.03 + (i % 16) / 2000 : (0.19 + 0.137 * i) % 1,
      duration: page.motion?.seconds ?? (flow ? 9 : 7) };
  });
  return { ...draft, pages, warnings };
}
