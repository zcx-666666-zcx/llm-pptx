import path from 'node:path';
import { createHash } from 'node:crypto';
import { imageSize } from 'image-size';
import { NS, descendants, elements, loadPackage, readXml } from '../package.js';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const val = node => node?.getAttributeNS(W, 'val') || '';
const first = (node, name) => node && elements(node).find(n => n.namespaceURI === W && n.localName === name);
const tidy = text => text.replace(/\s+/gu, ' ').trim();
function isIgnored(node) {
  if (node.namespaceURI !== W) return false;
  if (['del', 'moveFrom', 'instrText'].includes(node.localName)) return true;
  const hidden = node.localName === 'r' && first(first(node, 'rPr'), 'vanish');
  return Boolean(hidden && !['0', 'off', 'false'].includes(val(hidden)));
}

function textIn(node) {
  if (isIgnored(node)) return '';
  if (node.namespaceURI === W) {
    if (node.localName === 't') return node.textContent;
    if (['br', 'cr', 'tab'].includes(node.localName)) return ' ';
  }
  return elements(node).map(textIn).join('');
}

// A Word list number is usually absent from w:t. Only infer a step number
// for a complete, simple decimal definition. Unresolved and nested lists
// still carry a boundary so a partial list cannot look like a full one.
function numberingFor(doc) {
  const definitions = new Map(), lists = new Map();
  const top = (node, name) => node && elements(node).find(n =>
    n.namespaceURI === W && n.localName === name && n.getAttributeNS(W, 'ilvl') === '0');
  for (const entry of doc ? descendants(doc, W, 'abstractNum') : []) {
    definitions.set(entry.getAttributeNS(W, 'abstractNumId'), top(entry, 'lvl'));
  }
  for (const entry of doc ? descendants(doc, W, 'num') : []) {
    const base = definitions.get(val(first(entry,'abstractNumId')));
    const override = top(entry, 'lvlOverride');
    const level = first(override, 'lvl') || base;
    const start = val(first(override, 'startOverride')) || val(first(level, 'start'));
    if (start === '1' && val(first(level, 'numFmt')) === 'decimal' &&
        /^(?:%1[.)、）]?|\(%1\)|（%1）)$/u.test(val(first(level, 'lvlText')))) {
      lists.set(entry.getAttributeNS(W, 'numId'), { next: 1 });
    }
  }
  return (id, level) => {
    if (!id || id === '0') return null;
    const list = lists.get(id);
    const number = list && (!level || level === '0') ? list.next++ : null;
    return { id, number };
  };
}

function stylesFor(doc, numberOf) {
  const all = new Map((doc ? descendants(doc, W, 'style') : []).map(s => [s.getAttributeNS(W, 'styleId'), s]));
  return paragraph => {
    const props = first(paragraph, 'pPr');
    let style = val(first(props, 'pStyle')), level = val(first(props, 'outlineLvl'));
    let num = val(first(first(props, 'numPr'), 'numId')), depth = val(first(first(props, 'numPr'), 'ilvl'));
    const seen = new Set();
    while (style && !seen.has(style)) {
      const entry = all.get(style);
      const name = val(first(entry, 'name')) || style;
      if (/^(title|标题|文档标题)$/iu.test(name)) return { level: 0 };
      const match = name.match(/^(?:heading|标题)\s*([1-9])$/iu);
      if (match && level === '') return { level: Number(match[1]) };
      const inherited = first(first(entry, 'pPr'), 'numPr');
      num ||= val(first(inherited, 'numId'));
      depth ||= val(first(inherited, 'ilvl'));
      if (level === '') level = val(first(first(entry, 'pPr'), 'outlineLvl'));
      seen.add(style);
      style = val(first(entry, 'basedOn'));
    }
    const list = numberOf(num, depth);
    return { level: level !== '' && Number(level) < 9 ? Number(level) + 1 : null, ...(list ? { list } : {}) };
  };
}

// Resolve only relationships owned by word/document.xml. Linked pictures and
// hyperlinks are never fetched while reading a document.
export async function extractWordStory(bytes) {
  const zip = await loadPackage(bytes);
  const doc = await readXml(zip, 'word/document.xml');
  const body = descendants(doc, W, 'body')[0];
  if (!body) throw Error('Word 正文缺失');
  const optional = file => zip.file(file) ? readXml(zip, file) : null;
  const paragraph = stylesFor(await optional('word/styles.xml'), numberingFor(await optional('word/numbering.xml')));
  const media = new Map(), warnings = [], pictures = new Map(), blocks = [];
  if (zip.file('word/_rels/document.xml.rels')) {
    const rels = await readXml(zip, 'word/_rels/document.xml.rels');
    for (const rel of descendants(rels, NS.rel, 'Relationship')) {
      if (!rel.getAttribute('Type')?.endsWith('/image')) continue;
      if (rel.getAttribute('TargetMode') === 'External') {
        warnings.push('已忽略 Word 外链图片');
        continue;
      }
      const target = rel.getAttribute('Target') || '';
      const file = path.posix.normalize(target.startsWith('/') ? target.slice(1) : 'word/' + target);
      if (file.startsWith('word/media/') && !file.includes('\\')) media.set(rel.getAttribute('Id'), file);
    }
  }
  const seen = new Map();
  async function images(node) {
    const result = new Set();
    for (const blip of descendants(node, NS.a, 'blip')) {
      let parent = blip.parentNode, ignored = false;
      while (parent && parent !== node) {
        if (isIgnored(parent)) { ignored = true; break; }
        parent = parent.parentNode;
      }
      if (ignored) continue;
      const file = media.get(blip.getAttributeNS(NS.r, 'embed'));
      if (!file) continue;
      if (seen.has(file)) { result.add(seen.get(file)); continue; }
      const entry = zip.file(file);
      if (!entry || entry._data?.uncompressedSize > 12 * 1024 * 1024 || pictures.size >= 120) {
        warnings.push('跳过缺失、过大或超出数量限制的 Word 图像 ' + file);
        continue;
      }
      const buffer = await entry.async('nodebuffer');
      let dimensions;
      try { dimensions = imageSize(buffer); } catch { /* unsupported image */ }
      if (!dimensions || !['png', 'jpg', 'webp', 'gif'].includes(dimensions.type)
          || dimensions.width * dimensions.height > 40000000) {
        warnings.push('Word 图片格式或尺寸不受支持 ' + file);
        continue;
      }
      const id = sha256(buffer);
      seen.set(file, id);
      pictures.set(id, { id, source: file, width: dimensions.width, height: dimensions.height, ext: dimensions.type, buffer });
      result.add(id);
    }
    return [...result];
  }
  let length = 0;
  async function walk(node) {
    for (const item of elements(node)) {
      if (isIgnored(item)) continue;
      if (item.namespaceURI !== W || !['p', 'tbl'].includes(item.localName)) {
        if (['sdt', 'sdtContent', 'ins', 'customXml', 'moveTo'].includes(item.localName)) await walk(item);
        continue;
      }
      const table = item.localName === 'tbl';
      const rows = table ? elements(item).filter(n => n.localName === 'tr').map(row =>
        elements(row).filter(n => n.localName === 'tc').map(cell =>
          descendants(cell, W, 'p').map(p => tidy(textIn(p))).filter(Boolean).join(' '))) : undefined;
      const text = table ? rows.map(r => r.join(' | ')).join('\n') : tidy(textIn(item));
      const pictureIds = await images(item);
      const { level, list } = table ? { level: null } : paragraph(item);
      if (!text && !pictureIds.length) continue;
      length += text.length;
      if (length > 100000 || blocks.length >= 5000) throw Error('Word 超出 10 万字或 5000 个段落，请分卷处理');
      blocks.push({ id: blocks.length + 1, kind: table ? 'table' : level !== null && text ? 'heading' : 'paragraph',
        level, text, pictureIds, ...(table ? { rows } : {}), ...(list ? {list} : {}) });
    }
  }
  await walk(body);
  if (!blocks.some(b => b.text)) throw Error('Word 没有可提取的正文，扫描件需要先做 OCR');
  return { sha256: sha256(bytes), blocks, pictures: [...pictures.values()], warnings };
}

const chars = s => Array.from(s);
const short = (text, limit) => chars(text).length <= limit ? text : chars(text).slice(0, limit - 1).join('').replace(/[，。,.、\s]+$/u, '') + '…';
const sentences = s => s.split(/(?<=[。！？!?])|(?<=\.)\s+|\n/u).map(tidy).filter(Boolean);
const concept = s => s.replace(/^\s*(?:[（(][一二三四五六七八九十\d]+[）)]|[一二三四五六七八九十\d]+[、）)]|\d+\.\s+)\s*/u, '').replace(/[。！？!?]$/u, '');

// A long chapter (or an entire report pasted as one paragraph) should
// produce several reading beats. Keep original paragraph IDs, leave tables
// intact, and never manufacture a sentence boundary within a number.
function splitLongChapters(chapters) {
  const result = [];
  for (const chapter of chapters) {
    let current = { ...chapter, body: [] }, length = 0;
    const append = b => {
      if (length >= 250 && length + b.text.length > 520 && b.text && !b.rows) {
        result.push(current);
        current = { heading: null, context: [], body: [] };
        length = 0;
      }
      current.body.push(b);
      length += b.text.length;
    };
    for (const b of chapter.body) {
      if (b.rows || b.text.length <= 520) { append(b); continue; }
      let text = '', pictureIds = b.pictureIds;
      for (const sentence of sentences(b.text)) {
        if (text.length >= 250 && text.length + sentence.length > 410) {
          append({ ...b, text, pictureIds });
          text = '';
          pictureIds = [];
        }
        text += (text && /[.!?]$/.test(text) ? ' ' : '') + sentence;
      }
      if (text) append({ ...b, text, pictureIds });
    }
    result.push(current);
  }
  return result;
}

// An extractive fallback, without a model call. Preserve source order,
// qualifications and numbers. Rewrites supplied by Codex remain separate.
export function highlights(blocks, limit = 88) {
  const seen = new Set(), candidates = [];
  for (const block of blocks) {
    if (block.kind === 'heading' || !block.text) continue;
    const parts = sentences(block.text);
    for (const [i, text] of parts.entries()) {
      if (seen.has(text) || /^https?:\/\//i.test(text)) continue;
      seen.add(text);
      const score = (i === 0 ? 3 : 0) + (/\d/.test(text) ? 2 : 0) +
        (/因此|结果|表明|关键|负责|通过|导致|需要|由于|能够|发现|相比|其中|只有|如果/u.test(text) ? 2 : 0)
        + (text.length >= 10 && text.length <= 52 ? 1 : 0);
      candidates.push({ text, score, index: candidates.length, id: block.id });
    }
  }
  const chosen = [];
  let remaining = limit;
  for (const c of [...candidates].sort((a, b) => b.score - a.score || a.index - b.index)) {
    if (c.text.length > remaining) continue;
    chosen.push(c);
    remaining -= c.text.length + 1;
    if (chosen.length === 3) break;
  }
  if (!chosen.length && candidates.length) {
    const c = candidates[0];
    chosen.push({ ...c, text: short(c.text, limit) });
  }
  return chosen.sort((a, b) => a.index - b.index);
}

// An ordinal alone is not an instruction. Admit one uninterrupted list in
// procedural context. Don't infer a path through rankings or alternatives.
function numberedSteps(blocks) {
  if (blocks.some(b=>b.rows || b.pictureIds?.length) || blocks.filter(b=>b.kind==='heading').length>1) return;
  const items = [], context = [];
  for (const [i, b] of blocks.entries()) {
    const literal = b.kind==='paragraph' && b.text.match(/^(\d{1,3})(?:[、)）]\s*|\.\s+)(.+)$/u);
    if (!b.list && !literal) { context.push(b.text); continue; }
    const n = b.list ? b.list.number : Number(literal[1]);
    const label = (b.list ? b.text : literal[2]).trim().replace(/[。；;.]$/u,'');
    if (n !== items.length+1 || b.kind!=='paragraph' ||
        (items.length && (items[0].id!==b.list?.id || items.at(-1).i+1!==i)) ||
        !/^[\p{L}\p{N}][\p{L}\p{N} +.-]{0,7}$/u.test(label) || !/\p{L}/u.test(label)) return;
    items.push({ i, id:b.list?.id, block:b, label });
  }
  if (items.length < 3 || items.length > 5 || items.at(-1).i!==blocks.length-1) return;
  const cue = context.join('\n');
  if (!/(?:流程|步骤|按顺序|按次序|依次|操作顺序|如何|怎样|怎么|先.+再|\b(?:how to|steps?|procedure|workflow|process)\b)/iu.test(cue) ||
      /不分先后|不排序|无需按|不必按|无顺序|任选|任意顺序|并列|排名|选项|可以跳过|\b(?:unordered|any order|no particular order|alternatives?|options?|ranking)\b/iu.test(cue)) return;
  return items;
}

// Detect a procedure on complete sections, before pagination or model
// selection. A prefix of a longer list is not a shorter procedure.
export function wordSequences(source) {
  const sections=[];
  for (const b of source.blocks) {
    if (!sections.length || b.kind==='heading') sections.push([]);
    sections.at(-1).push(b);
  }
  return sections.map(numberedSteps).filter(Boolean).map(items=>({
    ids:items.map(s=>s.block.id),labels:items.map(s=>s.label)
  }));
}

export function containsSequence(ids,sequence) {
  const at=ids.indexOf(sequence.ids[0]);
  return at>=0 && sequence.ids.every((id,i)=>id===ids[at+i]);
}

export function draftFromWord(source, { maxPages = 24 } = {}) {
  if (!Number.isInteger(maxPages) || maxPages < 2 || maxPages > 60) throw Error('页数上限须为 2–60');
  const [firstText] = source.blocks.filter(b => b.text);
  const isTitle = firstText.kind === 'heading' || (firstText.kind === 'paragraph' && firstText.text.length <= 32 && !/[。！？]/u.test(firstText.text));
  const title = short(isTitle ? firstText.text : concept(sentences(firstText.text)[0]), 36);
  const rest = source.blocks.filter(b => !isTitle || b !== firstText);
  const hasHeadings = rest.some(b => b.kind === 'heading');
  const lead = [], chapters = [];
  let section;
  for (const b of rest) {
    if (b.kind === 'heading' || (!hasHeadings && (!section || section.body.reduce((n, v) => n + v.text.length, 0) >= 230))) {
      if (section && !section.body.length && b.kind === 'heading') {
        section.context.push(section.heading);
        section.heading = b;
      } else {
        section = { heading: b.kind === 'heading' ? b : null, context: [], body: [] };
        chapters.push(section);
      }
    }
    if (b.kind !== 'heading') (section?.body ?? lead).push(b);
  }
  const warnings = [...source.warnings];
  if (!rest.some(b => b.text)) throw Error('Word 只有标题，缺少可用于演示的正文');
  if (!chapters.length || lead.some(b => b.rows) || lead.reduce((n, b) => n + b.text.length, 0) > 300) {
    chapters.unshift({ heading: null, context: [], body: lead.splice(0) });
  }
  const sections = splitLongChapters(chapters);
  // Fold adjacent sections rather than discarding everything past the limit.
  const n = Math.min(sections.length, maxPages - 1);
  const sequences = wordSequences(source);
  if (n < sections.length) warnings.push(`${sections.length} 节合并为 ${n} 个内容页，详见逐页来源段落`);
  const page = (heading, blocks, kind, index) => {
    const ids = blocks.map(b=>b.id);
    const steps = kind !== 'cover' && sequences.some(s=>containsSequence(ids,s)) && numberedSteps(blocks);
    const prose = steps ? blocks.slice(0, -steps.length) : blocks;
    const key = highlights(prose.filter(b => b.kind !== 'table'), kind === 'cover' ? 50 : 88);
    const body = key.map(s => s.text).join(' ');
    const pageTitle = heading?.text || short(concept(body.split(/[，。;；：]/u)[0]) ||
      blocks.find(b => b.rows)?.rows[0].join(' · ') || title, 22);
    const fragments = blocks.filter(b => b.text && b !== heading);
    const notes = fragments.map((b, i) => {
      if (!i) return b.text;
      const last = fragments[i - 1];
      const separator = last.id !== b.id ? '\n' : /[.!?]$/.test(last.text) ? ' ' : '';
      return separator + b.text;
    }).join('');
    return {
      id: index, kind, title: short(pageTitle, kind === 'cover' ? 36 : 30), body,
      notes, blocks: [...new Set(blocks.map(b => b.id))],
      ...(steps ? {flow:steps.map(s=>s.label)} : {}),
      selected: [...new Set([...key.map(c => c.id), ...(steps ? steps.map(s=>s.block.id) : [])])],
      pictures: [...new Set(blocks.flatMap(b => b.pictureIds))],
      tables: blocks.filter(b => b.rows).map(b => b.rows), query: ''
    };
  };
  const cover = page(firstText, isTitle ? [firstText, ...lead] : lead, 'cover', 1);
  if (!isTitle && !cover.blocks.length) cover.blocks = [firstText.id];
  cover.title = title;
  const pages = [cover];
  for (let i = 0; i < n; i++) {
    const group = sections.slice(Math.floor(i * sections.length / n), Math.floor((i + 1) * sections.length / n));
    const blocks = group.flatMap(s => [...s.context, s.heading, ...s.body].filter(Boolean));
    pages.push(page(group[0].heading, blocks, i === n - 1 && n > 1 ? 'closing' : 'content', i + 2));
  }
  return { version: 1, sourceSha256: source.sha256, title, pages, warnings };
}
