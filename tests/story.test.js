import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, rm, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import PptxGenJS from 'pptxgenjs';
import { createCanvas } from '@napi-rs/canvas';
import { GifReader } from 'omggif';
import { NS, descendants, readXml, serialize, loadPackage } from '../src/package.js';
import { applyAnimationPlan } from '../src/animation.js';
import { runOwnedProcess } from '../src/run-resources.js';
import { draftFromWord, extractWordStory, highlights, sha256 } from '../src/story/document.js';
import { applyReview, composeGeneric, reviewTemplate, flowOf, keyQuantity, reviewedImage, planMotion } from '../src/story/editorial.js';
import { keywords, acquireImage, selectPhotos, englishTopics, searchCommons, illustrationTopic } from '../src/story/images.js';
import { genericPage } from '../src/story/layout.js';
import { directPlan, inspectScenes, slideFiles, animateStory } from '../src/story/motion.js';
import { addLoops, encodeLoop, verifyLoop, readLoop, validateLoops } from '../src/story/loops.js';
import { previewCues, unmatte } from '../src/story/preview.js';
import { pageLabel, writePlayer, foregroundLayers } from '../src/story/player.js';
import { photoScene } from '../src/story/canvas.js';
import { exampleWord } from '../src/story/workflow.js';
import { stage, loop, fill } from '../src/story/canvas.js';
import { storyDraft, sampleHash, timing } from '../examples/starlink-film/story.js';

const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const packageBytes = zip => zip.generateAsync({ type: 'nodebuffer' });
const p = (text, style) => `<w:p>${style ? '<w:pPr><w:pStyle w:val="' + style + '"/></w:pPr>' : ''}<w:r><w:t>${text}</w:t></w:r></w:p>`;
const cell = text => '<w:tc>' + p(text) + '</w:tc>';
const photo = (color, width = 640, height = 360) => {
  const c = createCanvas(width, height);
  fill(c.getContext('2d'), color, 0, 0, width, height);
  return c.toBuffer('image/png');
};
const temp = async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'word-story-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
};

async function doc(text, setup) {
  const zip = new JSZip();
  zip.file('word/document.xml', `<w:document xmlns:w="${w}" xmlns:a="${NS.a}" xmlns:r="${NS.r}"><w:body>${text}</w:body></w:document>`);
  setup?.(zip);
  return extractWordStory(await packageBytes(zip));
}

test('Word follows inherited headings, tables and live text, not tracked deletions, fields or hidden runs', async () => {
  const hidden = '<w:p><w:del><w:r><w:t>已删</w:t></w:r></w:del><w:r><w:rPr><w:vanish/></w:rPr><w:t>隐藏</w:t></w:r><w:r><w:instrText>FILE</w:instrText></w:r><w:ins><w:r><w:t>新内容</w:t></w:r></w:ins></w:p>';
  const table = '<w:tbl><w:tr>' + cell('地区') + cell('观测次数') + '</w:tr><w:tr>' + cell('北岸') + cell('12') + '</w:tr></w:tbl>';
  const source = await doc(p('观测', 'Title') + p('现场记录', 'custom') + hidden + table + p('结论', '标题2') + p('尚不能据此推断全年情况。'),
    z => z.file('word/styles.xml', `<w:styles xmlns:w="${w}"><w:style w:styleId="custom"><w:basedOn w:val="Heading2"/></w:style></w:styles>`));
  assert.deepEqual(source.blocks.map(b => b.level), [0, 2, null, null, 2, null]);
  assert.equal(source.blocks[2].text, '新内容');
  const draft = draftFromWord(source);
  assert.equal(draft.pages.length, 3);
  const page = draft.pages[1];
  assert.deepEqual(page.tables[0][1], ['北岸', '12']);
  assert.equal(page.body, '新内容');
  const composed = composeGeneric(draft, { records: draft.pages.map(() => ({})), warnings: [] });
  const view = genericPage(composed.pages[1], {});
  assert.equal(view.elements.find(e => e.type === 'table').rows[1][1].text, '12');
  assert.match(view.notes, /尚|北岸/);
});

const checkpoints = ['接收申请', '核对材料', '分配编号', '交付回执'];
async function numberedSource({ fmt = 'decimal', start = 1, title = '如何办理？', labels = checkpoints,
  inline = false, change = () => '', separate = false, punctuation = '%1.' } = {}) {
  const props = '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="7"/></w:numPr>';
  const style = '<w:pStyle w:val="task"/>';
  const rows = labels.map((v,i) => (separate && i===2 ? p('另有一组。') : '') +
    `<w:p><w:pPr>${change(i) || (inline ? props : style)}</w:pPr><w:r><w:t>${v}</w:t></w:r></w:p>`);
  return doc(p('办事指南', 'Title') + p(title, 'Heading2') + p('请携带原件。') + rows.join(''), z => {
    z.file('word/styles.xml', `<w:styles xmlns:w="${w}"><w:style w:styleId="task"><w:basedOn w:val="base"/></w:style>
      <w:style w:styleId="base"><w:pPr>${props}</w:pPr></w:style></w:styles>`);
    z.file('word/numbering.xml', `<w:numbering xmlns:w="${w}"><w:abstractNum w:abstractNumId="3"><w:lvl w:ilvl="0">
      <w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${punctuation}"/></w:lvl></w:abstractNum>
      <w:num w:numId="7"><w:abstractNumId w:val="3"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="${start}"/></w:lvlOverride></w:num></w:numbering>`);
  });
}
test('Word decimal steps survive extractive summarization, style inheritance and the review round trip', async () => {
  for (const inline of [true, false]) {
    const source = await numberedSource({ inline });
    const draft = draftFromWord(source);
    for (const d of [draft, applyReview(source,reviewTemplate(draft))]) {
      const page = planMotion(d,source).pages[1];
      assert.equal(page.motion.kind, 'route');
      assert.deepEqual(page.flow,checkpoints);
      assert.equal(page.body,'请携带原件。');
      assert.match(page.notes,/分配编号\n交付回执/);
      assert.ok(source.blocks.slice(-4).every(x => page.selected.includes(x.id)));
    }
  }
  const source = await doc(p('Install','Title') + p('How to install','Heading1') +
    ['1. Unpack','2. Check','3. Run'].map(x=>p(x)).join(''));
  assert.deepEqual(planMotion(draftFromWord(source),source).pages[1].flow,['Unpack','Check','Run']);
});
test('parallel, interrupted, restarted and ambiguous lists never assert a sequence', async () => {
  for (const opts of [{fmt:'bullet'}, {start:3}, {punctuation:'%1.%2.'}, {separate:true},
    {title:'注意事项'}, {title:'步骤不分先后'}, {labels:[...checkpoints,'备案','封存']},
    {change:i=>i===3?'<w:pStyle w:val="task"/><w:numPr><w:numId w:val="0"/></w:numPr>':''},
    {change:i=>i===1?'<w:pStyle w:val="task"/><w:numPr><w:ilvl w:val="1"/></w:numPr>':''}]) {
    const src = await numberedSource(opts);
    assert.equal(planMotion(draftFromWord(src),src).pages[1].flow,undefined,JSON.stringify(opts));
  }
  for(const rows of [['1.5 kg','2.5 kg','3.5 kg'], ['1、甲','3、乙','4、丙']]) {
    const src=await doc(p('指南','Title')+p('操作步骤','Heading1')+rows.map(x=>p(x)).join(''));
    assert.equal(planMotion(draftFromWord(src),src).pages[1].flow, undefined);
  }
});

test('Word only reads permitted embedded image bytes, deduplicates them and never follows external relations', async t => {
  const bytes = photo('#245465');
  const img = i => `<w:p><w:r><w:drawing><a:blip r:embed="${i}"/></w:drawing></w:r></w:p>`;
  const source = await doc(p('数据') + p('照片', 'Heading2') + p('正文') + img(1) + img(1) + img(2) + img(3), zip => {
    zip.file('word/_rels/document.xml.rels', `<Relationships xmlns="${NS.rel}"><Relationship Id="1" Type="${NS.r}/image" Target="media/p.png"/><Relationship Id="2" Type="${NS.r}/image" TargetMode="External" Target="https://example.com/private.png"/><Relationship Id="3" Type="${NS.r}/image" Target="../outside.png"/></Relationships>`);
    zip.file('word/media/p.png', bytes);
    zip.file('outside.png', photo('#000000'));
  });
  assert.equal(source.pictures.length, 1);
  assert.equal(source.pictures[0].id, sha256(bytes));
  assert.equal(source.warnings.length, 1);
  const prepared = await selectPhotos(draftFromWord(source), source, await temp(t), { fetchImpl: () => assert.fail('offline') });
  assert.equal(prepared.records[1].asset.origin, 'docx');
  assert.equal(sha256(await readFile(prepared.records[1].asset.file)), sha256(bytes));
});

test('extractive draft keeps dates, qualification, source order and every merged section', async () => {
  const plain = await doc(p('2024 年 9 月举行了第一场采样。复查需要 14 天。') + p('如果暴雨持续，采样就会延期。'));
  const overview = draftFromWord(plain);
  assert.match(overview.title, /^2024/);
  assert.deepEqual(overview.pages[0].blocks, [1]);
  assert.match(overview.pages[1].body, /如果暴雨持续/);
  const blocks = await doc(p('采样报告') + Array.from({ length: 7 }, (_, i) => p('章节' + i, 'Heading1') + p('共 ' + i + ' 组。')).join(''));
  const d = draftFromWord(blocks, { maxPages: 4 });
  assert.deepEqual(d.pages.flatMap(page => page.blocks), blocks.blocks.map(b => b.id));
  assert.ok(d.warnings.length);
  const chosen = highlights(blocks.blocks);
  assert.deepEqual(chosen.map(c => c.id), [3, 5, 7]);
  assert.throws(() => draftFromWord(blocks, { maxPages: 0 }));
  await assert.rejects(doc('<w:p/>'), /OCR/);
  await assert.rejects(doc(p('一'.repeat(100001))), /分卷/);
});

test('the Starlink treatment is anchored to the example Word and is never substituted into arbitrary documents', async () => {
  const example = await extractWordStory(await readFile(exampleWord));
  assert.equal(example.sha256, sampleHash);
  const draft = draftFromWord(example);
  assert.equal(example.blocks.length, 36);
  const film = storyDraft(draft);
  assert.equal(film.pages.length, 12);
  assert.equal(film.pages.reduce((v, s) => v + s.duration, 0), 93);
  assert.equal(film.pages[2].pictures[0], example.pictures[0].id);
  assert.ok(film.pages.every(p => p.facts.length && p.notes));
  assert.throws(() => storyDraft({ ...draft, sourceSha256: '0'.repeat(64) }), /不匹配/);
  const change = reviewTemplate(draft);
  const edited = applyReview(example, change);
  assert.equal(edited.pages.length, 12);
  assert.throws(() => applyReview(example, { ...change, sourceSha256: '1'.repeat(64) }));
  change.pages[0].blocks = [30000];
  assert.throws(() => applyReview(example, change), /段落不存在/);
});

test('short Chinese topic lookup respects redirects and does not send raw paragraphs, addresses or IDs', async () => {
  assert.equal(keywords('星链'), '星链');
  assert.equal(keywords('海上风电研究报告'), '海上风电');
  assert.doesNotMatch(keywords('联系人 abc@foo.com id=123456 https://server/path 海洋'), /abc|foo|123|server|path/);
  const calls = [];
  const aliases = await englishTopics(['海上风电', '完整的绝密正文需要隐私保护。', 'x@foo.cn'], async u => {
    calls.push(u.searchParams.get('titles'));
    return Response.json({ query: { converted: [{ from: '海上风电', to: '海上風電' }], redirects: [{ from: '海上風電', to: '離岸風力發電' }],
      pages: { 10: { title: '離岸風力發電', langlinks: [{ '*': 'Offshore wind power' }] } } } });
  });
  assert.deepEqual(calls, ['海上风电']);
  assert.equal(aliases.get('海上风电'), 'Offshore wind power');
});

test('public image candidates require author, supported license, resolution, subject match and no restrictions', async () => {
  const item = (title, license = 'CC BY 4.0', restriction = '', artist = 'Test') => ({
    title, imageinfo: [{ width: 1600, height: 900, mime: 'image/jpeg', url: 'https://upload.wikimedia.org/example.jpg',
      extmetadata: { Artist: { value: artist }, LicenseShortName: { value: license }, Restrictions: { value: restriction } } }] });
  const pages = [item('File:Ocean coast.jpg'), item('File:Ocean sunset.jpg', 'CC BY-NC 4.0'),
    item('File:Ocean sea.jpg', 'CC0', 'trademark'), item('Other.jpg'), item('File:Ocean logo.png'), item('Ocean', 'CC0', '', '')];
  const assets = await searchCommons('Ocean', { fetchImpl: () => Response.json({ query: { pages } }) });
  assert.deepEqual(assets.map(a => a.title), ['File:Ocean coast.jpg']);
});

test('artwork cache detects replacement, blocks redirects to unrelated hosts and honors offline mode', async t => {
  const dir = await temp(t), bytes = photo('#2f5873', 900, 560);
  const info = { title: '示意图', url: 'https://upload.wikimedia.org/test.png', sha256: sha256(bytes) };
  await assert.rejects(acquireImage(info, dir, { offline: true }), /缓存/);
  let calls = 0;
  const found = await acquireImage(info, dir, { fetchImpl: async (url, options) => {
    calls++; assert.equal(options.redirect, 'error'); return new Response(bytes);
  } });
  assert.equal((await acquireImage(info, dir, { offline: true })).cached, true);
  assert.equal(calls, 1);
  await writeFile(found.file, 'replaced');
  await assert.rejects(acquireImage(info, dir), /已改变/);
  await assert.rejects(acquireImage({ url: 'https://example.com/photo.png' }, dir), /允许/);
});

async function sampleDeck(n = 2) {
  const deck = new PptxGenJS();
  deck.layout = 'LAYOUT_WIDE';
  const scenes = [];
  for (let i = 0; i < n; i++) {
    const s = deck.addSlide(), image = photo(['#111122', '#eeeeee', '#ffffff', '#001333'][i]);
    scenes.push({ page: i + 1, scene: 'page' + i, sha256: sha256(image), duration: 2 });
    s.addImage({ data: 'image/png;base64,' + image.toString('base64'), x: 0, y: 0, w: 40 / 3, h: 7.5 });
    s.addText('标题' + i, { x: 0.7, y: 1, w: 6, h: 1, fontSize: 38 });
    s.addText('介绍' + i, { x: 0.7, y: 3, w: 6, h: 1, fontSize: 22 });
  }
  const bytes = await deck.write({ outputType: 'nodebuffer' });
  return { bytes, library: { scenes } };
}

test('saved slide order and original IDs control the timeline even after a manual text edit', async () => {
  const { bytes, library } = await sampleDeck();
  const zip = await loadPackage(bytes);
  const pres = await readXml(zip, 'ppt/presentation.xml');
  const [a, b] = descendants(pres, NS.p, 'sldId');
  a.parentNode.insertBefore(b, a);
  zip.file('ppt/presentation.xml', serialize(pres));
  const file = (await slideFiles(zip))[0];
  const slide = await readXml(zip, file);
  descendants(slide, NS.a, 't')[0].textContent = '现场改过的标题';
  zip.file(file, serialize(slide));
  const saved = await packageBytes(zip);
  const { plan, matches } = await inspectScenes(saved, library);
  assert.deepEqual(matches.map(m => m.scene), ['page1', 'page0']);
  const edited = directPlan(plan, matches);
  assert.notEqual(edited.fingerprint, (await inspectScenes(bytes)).plan.fingerprint);
  assert.deepEqual(edited.slides[0].steps.map(s => s.trigger), ['auto', 'withPrev']);
  assert.ok(edited.slides[0].steps[0].label.includes('现场改过的标题'));
  assert.ok(!edited.slides.some((p, i) => p.steps.some(s => s.targets.includes(matches[i].target))));
  const out = await applyAnimationPlan(saved, edited);
  assert.equal(out.report.animatedObjects, 4);
  const result = await loadPackage(out.buffer);
  const output = await readXml(result, file);
  assert.equal(descendants(output, NS.a, 't')[0].textContent, '现场改过的标题');
  const trans = descendants(output, NS.p, 'transition')[0];
  assert.equal(trans.getAttribute('advClick'), '1');
  assert.equal(trans.hasAttribute('advTm'), false);
  const preserved = await inspectScenes(out.buffer, library);
  assert.deepEqual(preserved.matches.map(m => m.preserved), ['已有动画', '已有动画']);
  assert.equal(directPlan(preserved.plan, preserved.matches).slides[0].steps.length, 0);
  await assert.rejects(applyAnimationPlan(bytes, edited), /不一致/);
});

test('hidden, cropped, replaced and repositioned photos do not receive a stale overlay', async () => {
  const { bytes, library } = await sampleDeck(4);
  const zip = await loadPackage(bytes);
  for (const [i, file] of (await slideFiles(zip)).entries()) {
    const slide = await readXml(zip, file);
    if (!i) slide.documentElement.setAttribute('show', 'false');
    if (i === 1) {
      const crop = slide.createElementNS(NS.a, 'a:srcRect');
      crop.setAttribute('r', '5000');
      descendants(slide, NS.p, 'blipFill')[0].appendChild(crop);
    }
    if (i === 2) descendants(descendants(slide, NS.p, 'pic')[0], NS.a, 'off')[0].setAttribute('x', '5000');
    if (i === 3) library.scenes[i].sha256 = 'f'.repeat(64);
    zip.file(file, serialize(slide));
  }
  const saved = await packageBytes(zip);
  const { plan, matches } = await inspectScenes(saved, library);
  assert.ok(matches.every(m => !m.target));
  assert.equal(matches[0].preserved, '隐藏页');
  for (const p of plan.slides.slice(1)) assert.ok(p.warnings.some(v => v.includes('底图已替换')));
  const animated = await applyAnimationPlan(saved, directPlan(plan, matches));
  assert.equal(animated.report.skippedSlides, 1);
  assert.equal(await addLoops(animated.buffer, matches, plan.size, '/unused'), null);
  await assert.rejects(inspectScenes(saved, { scenes: [library.scenes[0], library.scenes[0]] }), /重复/);
});

async function syntheticLoop(dir) {
  const palette = async (_exe, args, options) => {
    let count = 0;
    for await (const frame of options.input) { assert.equal(frame.length, 320 * 180 * 4); count++; }
    assert.equal(count, 30);
    const c = createCanvas(16, 16);
    fill(c.getContext('2d'), '#fff', 0, 0, 16, 16);
    fill(c.getContext('2d'), '#000', 0, 0, 1, 1);
    await writeFile(args.at(-1), c.toBuffer('image/png'));
  };
  const { canvas, ctx } = stage(0.25);
  fill(ctx, '#fff');
  const paint = loop(canvas, (c, t) => fill(c, '#000', 400 + 200 * Math.sin(2 * Math.PI * t), 200, 40, 60));
  return encodeLoop(palette, dir, { id: 1, phase: 0, duration: 2 }, paint, { width: 320, fps: 8 });
}

test('transparent delta frames decode without overrun and reset the moving area at the loop seam', async t => {
  const log = t.mock.method(console, 'log', () => {});
  const dir = await temp(t), item = await syntheticLoop(dir);
  assert.equal(item.frames, 16);
  assert.equal(item.box.w, 320);
  assert.ok(item.activeRegion.w < item.box.w);
  const data = await readLoop(dir, { loop: item, duration: 2 });
  const gif = new GifReader(data);
  const screen = Buffer.alloc(320 * 180 * 4);
  gif.decodeAndBlitFrameRGBA(0, screen);
  const first = Buffer.from(screen);
  for (let i = 1; i < gif.numFrames(); i++) gif.decodeAndBlitFrameRGBA(i, screen);
  assert.ok(!screen.equals(first));
  gif.decodeAndBlitFrameRGBA(0, screen);
  assert.ok(screen.equals(first));
  assert.equal(log.mock.callCount(), 0);
  assert.throws(() => verifyLoop(data, { ...item, sha256: 'b'.repeat(64) }), /摘要/);
  await assert.rejects(readLoop(dir, { loop: { ...item, file: '../01.gif' }, duration: 2 }), /有效/);
  await assert.rejects(readLoop(dir, { loop: item, duration: 7 }), /时长/);
});

test('loop insertion preserves native objects, timings, notes, other slides and verified image hashes', async t => {
  const dir = await temp(t), item = await syntheticLoop(dir);
  const { bytes, library } = await sampleDeck();
  library.scenes[0].loop = item;
  const { plan, matches } = await inspectScenes(bytes, library);
  const out = await applyAnimationPlan(bytes, directPlan(plan, matches));
  const film = await addLoops(out.buffer, matches, plan.size, dir);
  assert.equal(film.media.length, 1);
  assert.ok(film.structural.allOriginalObjectsAndTimingPreserved && film.structural.hashesAndLayersVerified);
  const altered = await loadPackage(film.buffer);
  altered.file(film.media[0].part, 'invalid');
  await assert.rejects(validateLoops(out.buffer, await packageBytes(altered), film.media), /内容变化/);
});

test('black/white mattes preserve text edges and fractional alpha, and cues follow actual object bounds', async () => {
  const mask = (...data) => ({ data: new Uint8ClampedArray(data), width: 3, height: 1 });
  const black = mask(255, 20, 100, 255, 0, 0, 0, 255, 64, 32, 0, 255);
  const white = mask(255, 20, 100, 255, 255, 255, 255, 255, 191, 159, 127, 255);
  assert.deepEqual([...unmatte(black, white).data], [255,20,100,255,0,0,0,0,128,64,0,128]);
  const { bytes, library } = await sampleDeck();
  const { plan, matches } = await inspectScenes(bytes, library);
  const p = directPlan(plan, matches);
  const cues = previewCues(p, p.slides[0], 1920, 1080);
  assert.deepEqual(cues.map(c => [c.at, c.w, c.h]), [[100, 864, 144], [365, 864, 144]]);
});

test('owned child receives frames via backpressure and propagates errors from the source', async () => {
  async function* parts() { yield Buffer.alloc(131072); yield Buffer.alloc(5); }
  const cmd = ['-e', 'let n=0;process.stdin.on("data",c=>n+=c.length).on("end",()=>console.log(n));'];
  const r = await runOwnedProcess(process.execPath, cmd, { input: parts() });
  assert.equal(r.stdout.trim(), '131077');
  async function* broken() { yield Buffer.alloc(1024); throw Error('frame source failed'); }
  await assert.rejects(runOwnedProcess(process.execPath, cmd, { input: broken() }), /frame source failed/);
});

test('a long Word paragraph spans multiple slides and retains sentence order and source provenance', async () => {
  const sentences = Array.from({ length: 70 }, (_, i) => '第' + (i + 1) + '组样本浓度均为 3.7%，记录已经复核。');
  const source = await doc(p('长文档', 'Title') + p('采样方法', 'Heading1') + p(sentences.join('')));
  const draft = draftFromWord(source);
  assert.ok(draft.pages.length >= 4);
  assert.equal(draft.pages.slice(1).map(v => v.notes).join(''), sentences.join(''));
  assert.ok(draft.pages.slice(1).every(page => page.blocks.includes(3)));
  assert.equal(draftFromWord(source, { maxPages: 2 }).pages[1].notes.replaceAll('\n', ''), sentences.join(''));
  assert.ok(draft.pages.every(item => !item.body.includes('3. 7')));
});

test('literal flow sequences become editable nodes, while lists, ranges and expressions stay intact', async () => {
  const example = '机组 → 汇流站 → 海缆 → 电网。 沿这条线路送到岸上。';
  const flow = flowOf({ body: example });
  assert.deepEqual(flow, { labels: ['机组', '汇流站', '海缆', '电网'], body: '沿这条线路送到岸上。' });
  assert.equal(flowOf({ body: '机组、汇流站、海缆和电网。' }), null);
  assert.equal(flowOf({ body: '1 → 2 → 3' }), null);
  assert.equal(flowOf({ body: '上游 → 中游 → 下游 → 其他 → 结束 → 未知' }), null);
  const src = await doc(p('海上风电', 'Title') + p('线路', 'Heading1') + p(example));
  const draft = draftFromWord(src);
  const record = { asset: null };
  const page = composeGeneric(draft, { records: [record, record], warnings: [] }).pages[1];
  assert.equal(page.variant, 'flow');
  assert.equal(page.duration, 9);
  const spec = genericPage(page, record);
  assert.deepEqual(spec.elements.slice(-4).map(el => el.paragraphs[0].runs[0].text), flow.labels);
  assert.ok(spec.elements.slice(-4).every(el => el.type === 'text'));
  const render = await photoScene(page, null, 0.25);
  const a = sha256(render(0).data());
  assert.notEqual(a, sha256(render(0.3).data()));
  assert.equal(a, sha256(render(1).data()));
  const review = reviewTemplate(draft);
  review.pages[1].flow = ['孤立的一个节点'];
  assert.throws(() => applyReview(src, review));
  assert.equal(keyQuantity('在场约 20 万人次。'), '约 20 万人次');
  assert.equal(keyQuantity('路径长度 550 公里。'), '550 公里');
  for (const v of ['1 至 10 万人', '80%–90%', '1,234,567 万元', '不少于 3 小时以上',
      '减少 -40%', '达到 26% 左右', '≥3 毫秒', '100/300 万人']) assert.equal(keyQuantity(v), '', v);
});

test('image queries disambiguate electric power, honor deliberate overrides, and reprise the title for a figurative closing', () => {
  const title = '海上风电';
  assert.equal(illustrationTopic({ title: '海底电缆', body: '送到升压站。' }, title), 'Submarine power cable');
  assert.equal(illustrationTopic({ title: '海底电缆', body: '光缆通信' }, '数据通信'), '海底电缆');
  assert.equal(illustrationTopic({ title: '海上的风，岸上的灯', kind: 'closing' }, title), title);
  assert.equal(illustrationTopic({ title: '海底电缆', query: 'Ethernet' }, title), 'Ethernet');
});

test('a busy Commons search retries at most once, deduplicates empty results and falls back locally', async t => {
  const dir = await temp(t);
  let calls = 0;
  const fetchImpl = async () => { calls++; return new Response('', { status: 429, headers: { 'retry-after': '0' } }); };
  const page = { title: 'Ocean', tables: [], pictures: [] };
  const draft = { title: 'Ocean', pages: [{...page, id: 1}, {...page, id: 2}, {...page, id: 3, flow: ['a','b','c']}] };
  const result = await selectPhotos(draft, { pictures: [] }, dir, { online: true, fetchImpl });
  assert.equal(calls, 2);
  assert.equal(result.warnings.filter(s => s.includes('抽象插画')).length, 2);
  assert.ok(result.records.every(r => !r.asset));
  const scene = await photoScene({ id: 1, variant: 'cover', title: 'Ocean', body: '' }, null, 0.25);
  const key = sha256(scene(0).data());
  assert.notEqual(key, sha256(scene(0.6).data()));
  assert.equal(key, sha256(scene(1).data()));
  await selectPhotos(draft, { pictures: [] }, dir, { online: false, fetchImpl });
  assert.equal(calls, 2);
});

test('overlapping user edits stay in the uncut matte, isolated objects retain their saved coordinates', async () => {
  const image = photo('#ee5544', 480, 270);
  const cues = [{ x: 0, y: 0, w: 120, h: 25, duration: 600, at: 0 },
    { x: 90, y: 10, w: 70, h: 35, duration: 500, at: 400 }, { x: 240, y: 135, w: 120, h: 27, duration: 600, at: 450 }];
  const { base, layers } = await foregroundLayers(image, cues);
  assert.ok(base.startsWith('data:image/png;'));
  assert.equal(layers.length, 1);
  assert.equal(layers[0].x, 0.5);
  assert.equal(layers[0].w, 0.25);
  await assert.rejects(foregroundLayers(image, [{ ...cues[0], x: -10 }]), /尺寸/);
});

test('offline player keeps the narrated heading, safe JSON, inert media and a hashed inline control script', async t => {
  const dir = await temp(t);
  const title = '电缆 </script><script>BAD</script>';
  const page = { number: 1, objects: [{ text: '标签', id: '8', bounds: { y: 12, h: 25 } },
    { text: title, id: '7', bounds: { y: 14, h: 39 } }], steps: [{ targets: ['7'] },{ targets: ['8'] }] };
  assert.equal(pageLabel(page), title);
  const clip = Buffer.from('media fixture');
  const image = photo('#071729', 640, 360);
  const first = path.join(dir, 'segments/01.png');
  await mkdir(path.join(dir, 'segments'));
  await writeFile(first, image);
  await writeFile(path.join(dir, '01.mp4'), clip);
  const preview = { file: path.join(dir, 'preview.mp4'), segments: [{ page: 1, cues: [] }] };
  const record = { clip: { file: '01.mp4', bytes: clip.length, sha256: sha256(clip) } };
  const matches = [{ page: 1, target: '1', record }];
  const file = await writePlayer(dir, dir, { matches, plan: { slides: [page] } }, preview, { files: [first] });
  const html = await readFile(file, 'utf8');
  const frames = JSON.parse(html.match(/id="frames">([\s\S]*?)<\/script>/)[1]);
  const script = html.match(/id="controls">([\s\S]*?)<\/script>/)[1];
  assert.ok(html.includes("script-src 'sha256-" + createHash('sha256').update(script).digest('base64') + "'"));
  assert.equal(frames[0].label, title);
  assert.ok(!html.includes('<script>BAD'));
  assert.equal(frames[0].video, 'data:video/mp4;base64,' + clip.toString('base64'));
  assert.equal(html.includes(dir), false);
  assert.equal(html.includes('http://'), false);
  assert.equal(html.includes('https://'), false);
});

test('a photo-heavy section keeps up to three editable originals in document order and reports the rest', async t => {
  const dir = await temp(t);
  const photos = ['#d96644','#112233','#33aadd','#ddcc77'].map((color,i) => {
    const buffer = photo(color, i % 2 ? 640 : 320, 360);
    return { buffer, id: sha256(buffer), width: i % 2 ? 640 : 320, height: 360, ext: 'png', source: 'word/media/' + i };
  });
  const draft = { title: '照片集', warnings: [], pages: [
    { id: 1, kind: 'cover', title: '照片集', body:'', tables:[], pictures:[], notes:'', blocks:[1] },
    { id: 2, kind: 'content', title: '对比', body:'同一条路线上的三个位置。', tables:[], pictures: photos.map(p => p.id), notes:'', blocks:[2] }
  ] };
  const selection = await selectPhotos(draft, { pictures: [...photos].reverse() }, dir);
  assert.deepEqual(selection.records[1].more.map(p => p.sha256), photos.slice(1,3).map(p => p.id));
  assert.match(selection.warnings.at(-1), /1 张图片未用/);
  const page = composeGeneric(draft, selection).pages[1];
  assert.equal(page.variant, 'gallery');
  const output = genericPage(page, selection.records[1]);
  const images = output.elements.filter(e => e.type === 'image');
  assert.equal(images.length, 3);
  assert.ok(images.every((p,i) => (!i || images[i - 1].x + images[i - 1].w < p.x) && p.x + p.w <= 1280));
  for (const [i, el] of images.entries()) {
    assert.ok(Math.abs(el.w / el.h - photos[i].width / photos[i].height) < 0.01);
  }
});

test('the offline cover and closing may reuse documentary photographs without consuming the editable gallery', async t => {
  const dir = await temp(t);
  const a = createCanvas(1280, 720);
  const pictures = ['#274a3e', '#8d582a'].map((color, i) => {
    fill(a.getContext('2d'), color);
    const buffer = a.toBuffer('image/jpeg', 90);
    return { buffer, id: sha256(buffer), source: 'word/media/sea-' + i, width: 1280, height: 720, ext: 'jpg' };
  });
  const draft = { title:'海岛', pages:['cover','content','closing'].map((kind, i) =>
    ({ kind, title:'海面', tables:[], id:i+1, pictures:i === 1 ? pictures.map(p => p.id) : [] })) };
  const selected = await selectPhotos(draft, { pictures }, dir, { fetchImpl: () => assert.fail('offline') });
  assert.equal(selected.records[0].asset.sha256, pictures[0].id);
  assert.equal(selected.records[2].asset.sha256, pictures[1].id);
  assert.equal(selected.records[1].more.length, 1);
  assert.deepEqual(selected.warnings, []);
});

test('a reviewed local illustration overrides remote lookup and records attribution without fetching references', async t => {
  const dir = await temp(t), image = photo('#1177bf', 1440, 900);
  await writeFile(path.join(dir, 'approved.png'), image);
  const art = await reviewedImage({ file:'approved.png', credit:'示意图由讲者绘制' }, dir);
  assert.equal(art.sha256, sha256(image));
  const record = { id:1, title:'海面', kind:'cover', pictures:[], tables:[] };
  const selected = await selectPhotos({ title:'海面', pages:[record] }, { pictures:[] }, dir, {
    overrides: new Map([[1, art]]), online:true, fetchImpl: () => assert.fail('unexpected network request')
  });
  assert.equal(selected.records[0].asset.author, '示意图由讲者绘制');
  assert.equal(selected.records[0].asset.origin, 'reviewed');
  assert.deepEqual(selected.warnings, []);
});

test('a newly saved deck cannot be silently substituted between rendering and binding', async t => {
  const dir = await temp(t), file = path.join(dir, 'fresh.pptx');
  const { bytes } = await sampleDeck(1);
  await writeFile(file, bytes);
  await assert.rejects(animateStory({ dir }, file, null, { fingerprint: 'f'.repeat(64) }), /源文件发生了变化/);
  assert.equal(sha256(await readFile(file)), sha256(bytes));
});

test('overlarge dimensions or frame counts fail before allocating the decoding surface', async t => {
  const dir = await temp(t), loop = await syntheticLoop(dir);
  const data = await readFile(path.join(dir, loop.file));
  assert.throws(() => verifyLoop(data, { ...loop, box:{ ...loop.box, width:50000 } }), /画布/);
  assert.throws(() => verifyLoop(data, { ...loop, frames: 12000 }), /参数/);
});

test('portable credits follow the page order and attribute photos without leaking document paths or executing markup', async () => {
  const { sourceGuide } = await import('../src/story/sources.js');
  const one = { file: '/private/素材/1.jpg', title: '图 A (湾区)', author: '图像社 [原图](bad)', license: 'CC BY 4.0',
    terms: 'https://creativecommons.org/licenses/by/4.0', source: 'https://example.org/view_(2024).jpg',
    additional: [{ origin: 'docx', file: '/private/工作图.png', source: 'word/media/image1.png' }] };
  const draft = { title: '课件 <script>', pages: [
    { id: 1, title: '开场', blocks: [1,2], sources: ['https://example.org/facts', 'javascript:bad', 'https://a:b@example.org/'] },
    { id: 2, title: '观察', blocks: [3], table: { cells: [] } },
    { id: 3, title: '收束', blocks: [4], flow: ['甲','乙','丙'] }
  ] };
  const md = sourceGuide(draft, { 1: one, 2: { title: '旁注图未采用' } });
  for (const part of ['课件', 'CC BY 4.0', 'view_%282024%29.jpg', 'https://example.org/facts', '内嵌图',
    '第 1、2 段', '表格', '顺序', '开场', '收束']) assert.ok(md.includes(part), part);
  for (const unsafe of ['<script>', 'javascript:', '/private/', 'a:b@', '[原图](bad)', '旁注图未采用']) assert.ok(!md.includes(unsafe), unsafe);
});

test('the Starlink guide credits all artwork, diagrams, sources and geographic qualifications', async () => {
  const { sourceGuide } = await import('../src/story/sources.js');
  const draft = storyDraft(draftFromWord(await extractWordStory(await readFile(exampleWord))));
  const assets = JSON.parse(await readFile(new URL('../examples/starlink-film/assets.json', import.meta.url)));
  const md = sourceGuide(draft, assets);
  for (const asset of Object.values(assets)) assert.ok(md.includes(asset.author), asset.author);
  for (const p of draft.pages) {
    for (const fact of p.facts) assert.ok(md.includes(fact));
    assert.ok(md.includes(p.direction));
  }
  assert.equal(md.match(/^## 第 /gm).length, 12);
  assert.equal(md.match(/ImagePerson/g).length, 1);
});

test('ordered Word steps animate in source order even when only three lines were selected for the summary', async () => {
  const lines = ['第一步：接入船内网络', '第二步：发往卫星', '第三步：地面网关接收', '第四步：交给收件人'];
  const src = await doc(p('海上通信','Title') + p('照片怎样抵达岸上','Heading1') + p('先看从手机到收件人的四个环节。') + lines.map(s=>p(s)).join(''));
  const draft = draftFromWord(src);
  const page = draft.pages[1];
  const flow = flowOf(page);
  assert.deepEqual(flow, { labels: ['接入船内网络','发往卫星','地面网关接收','交给收件人'], body: '先看从手机到收件人的四个环节。' });
  assert.deepEqual(flowOf({ body: '步骤 1：核对。步骤 2：打包。步骤 3：发出。' }), { labels: ['核对','打包','发出'], body: '' });
  for (const example of [
    '第1步：开始\n第3步：发出\n第4步：结束',
    '步骤1：接收\n步骤1：发送\n步骤2：结束',
    '第一：甲\n第二：乙\n第三：丙',
    '第一步：开始\n第二步：这里的说明文字实在太长了\n第三步：结束',
    '第一步：前端\n第二步：后端\n第三步：联调\n第四步：复测\n第五步：发布\n第六步：核对'
  ]) assert.equal(flowOf({ body: example.split('\n').slice(0,3).join(' '), notes:example }), null);
});

test('headline quantities retain bounds and reject misleading parts of a measurement', () => {
  for (const a of ['少于 20 万人', '不低于 20 万人','大约 55 公里','减少 9%','超过 3 小时','下降约 8%']) {
    assert.equal(keyQuantity('当年' + a + '。'), a, a);
  }
  for (const a of ['从 2% 增加到 9%', '由 300 公里降至 200 公里', '每 30 公里有一处', '年增 5% 至 6%', '20 小时内',
    '不高于 -20%', '每年 3 万人次以上', '1.1—1.4 万人', '3 公里/小时', '约 2 至 3 公里']) {
    assert.equal(keyQuantity(a), '', a);
  }
});

test('an unmodified review retains a full-length Word cover and never silently drops a requested figure behind a table', async () => {
  const name = '远洋邮轮通信覆盖、星间切换与地面网关如何影响一张照片的传输过程';
  assert.ok(Array.from(name).length > 30 && Array.from(name).length <= 36);
  const src = await doc(p(name,'Title') + p('观察','Heading1') + p('海上通信需要多个部分共同完成。'));
  const template = reviewTemplate(draftFromWord(src));
  assert.equal(applyReview(src, template).pages[0].title, name);
  template.pages[1].title = name;
  assert.throws(() => applyReview(src, template));
  const base = draftFromWord(src);
  base.pages[1].tables = [[['位置','数量'],['甲板','10']]];
  base.pages[1].art = { file: 'photo.jpg', credit: '船队' };
  const result = composeGeneric(base,{ records: [{asset:null},{asset:{origin:'reviewed'}}], warnings: [] });
  assert.equal(result.pages[1].variant,'table');
  assert.ok(result.warnings.some(w => w.includes('指定配图') && w.includes('第 2 页')));
});

async function mediaFixture(t) {
  const {createFrames} = await import('../src/story/video.js');
  const {bindRecipe} = await import('../src/story/posters.js');
  const dir = await temp(t);
  const run = async () => ({
    dir: await mkdtemp(path.join(dir, 'edition-')),
    state:{warnings:[]}, log:async()=>{},
    exec: async exe => { throw Error('unexpected '+exe); }
  });
  const page={id:1,scene:'word-plate',variant:'plate',duration:2,phase:0};
  const paint=async () => {
    const c=createCanvas(1920,1080);
    c.getContext('2d').fillRect(0,0,520,324);
    return ()=>c;
  };
  const original=await createFrames(await run(),[page],paint);
  const index=JSON.parse(await readFile(path.join(original,'index.json')));
  const prior=index.scenes[0];
  prior.loop=await syntheticLoop(original);
  // Fixture for the bound byte-copy path. Playback is exercised separately
  // with a real encoder and a fresh ffprobe read.
  const bytes=Buffer.from('0000ftypisom-test-payload');
  await writeFile(path.join(original,'01.mp4'),bytes);
  prior.clip={bytes:bytes.length,sha256:sha256(bytes),file:'01.mp4',fps:24,frames:48,
    width:1920,height:1080,durationMs:2000,codec:'h264',audio:false,pixelFormat:'yuv420p',distinctSourceSamples:9};
  const recipe={version:1,sample:false,pages:[page],art:{}};
  const posters=async (changed=[],bound=true)=>{
    await writeFile(path.join(original,'index.json'),JSON.stringify(index));
    if(bound)await bindRecipe(original,recipe);
    const {restoreRecipe}=await import('../src/story/workflow.js');
    await writeFile(path.join(original,'recipe.json'),JSON.stringify(recipe));
    const restored=await restoreRecipe(original, JSON.parse(await readFile(path.join(original,'index.json'))));
    assert.equal(typeof restored.posters.verify,'function');
    return {...restored.posters,changed:new Set(changed)};
  };
  const build=async (options={},params={})=>{
    const job=await run();
    const folder=await createFrames(job,[{...page,...params}],paint,{retainMedia:true,posters:await posters(),...options});
    const record=JSON.parse(await readFile(path.join(folder,'index.json'))).scenes[0];
    return {record,folder,state:job.state};
  };
  return {build,posters,prior,original,bytes};
}

test('refresh carries matching background files into a self-contained scene library without any encoder', async t => {
  const {build,prior,original,bytes}=await mediaFixture(t);
  const {record,folder,state}=await build();
  assert.deepEqual(record,prior);
  assert.deepEqual(state.mediaReuse.clips,[1]);
  assert.deepEqual(state.mediaReuse.loops,[1]);
  assert.deepEqual(state.warnings,[]);
  assert.deepEqual(await readFile(path.join(folder,'01.mp4')),bytes);
  await writeFile(path.join(original,'01.mp4'),'later');
  assert.deepEqual(await readFile(path.join(folder,'01.mp4')),bytes);
  assert.deepEqual(await readLoop(folder,record),await readLoop(original,prior));
});

test('refresh never carries changed, unbound, mistimed, misnamed or damaged media into new scenes', async t => {
  const {build,posters,prior,original}=await mediaFixture(t);
  for (const {record} of [
    await build({posters:await posters([1])}),
    await build({posters:await posters([],false)}),
    await build({},{duration:3})
  ]) {
    assert.equal(record.clip,undefined);
    assert.equal(record.loop,undefined);
  }
  prior.clip.file='02.mp4';
  await writeFile(path.join(original,'02.mp4'),await readFile(path.join(original,'01.mp4')));
  prior.loop.file='../01.gif';
  const names=await build();
  assert(!names.record.clip&&!names.record.loop);
  assert(names.state.warnings.length>=1);
  prior.clip.file='01.mp4';prior.loop.file='01.gif';
  prior.clip.frames=49;
  const frame=await build();
  assert(!frame.record.clip && frame.record.loop);
  prior.clip.frames=48;
  await writeFile(path.join(original,'01.mp4'),Buffer.alloc(prior.clip.bytes));
  await writeFile(path.join(original,'01.gif'),Buffer.alloc(prior.loop.bytes));
  const damaged=await build();
  assert(!damaged.record.clip&&!damaged.record.loop);
  assert(damaged.state.warnings.some(w=>String(w).includes('第 1 页')));
});

test('incremental frame generation observes the new GIF budget and can reuse only the requested format',async t=>{
  const {build,prior}=await mediaFixture(t);
  const result=await build({loops:true,budget:prior.loop.bytes,retainMedia:false});
  assert.deepEqual(result.record.loop,prior.loop);
  assert.equal(result.record.clip,undefined);
  await assert.rejects(build({loops:true,budget:prior.loop.bytes-1,retainMedia:false}),/unexpected ffmpeg/);
});


test('saved-deck inspection follows slide identity after reordering without exposing hidden slide text',async t=>{
  const {inspectEdits,writeInspection} = await import('../src/story/edits.js');
  const {bytes,library}=await sampleDeck(3);
  library.version=1;
  const zip=await loadPackage(bytes);
  const pres=await readXml(zip,'ppt/presentation.xml');
  const [a,b]=descendants(pres,NS.p,'sldId');
  a.parentNode.insertBefore(b,a);
  zip.file('ppt/presentation.xml',serialize(pres));
  const [first,second,last]=await slideFiles(zip);
  const title='现场修订</script>$&<img src=x>';
  for(const [file,name]of [[first,title],[last,'隐藏客户名字']]){
    const s=await readXml(zip,file);
    descendants(s,NS.a,'t')[0].textContent=name;
    if(file===last)s.documentElement.setAttribute('show','0');
    zip.file(file,serialize(s));
  }
  const saved=await packageBytes(zip);
  const dir=await temp(t);
  const recipe={version:1,art:{},pages:library.scenes.map(s=>({id:s.page,scene:s.scene,title:'标题'+(s.page-1)}))};
  const report=await inspectEdits(saved,library,recipe);
  const oldRecipe=structuredClone(recipe);
  oldRecipe.pages[1].title='分镜阶段早期标题';
  const exact=await inspectEdits(saved,library,oldRecipe,bytes);
  assert.equal(exact.baselineSha256,sha256(bytes));
  assert.equal(exact.pages[0].previousTitle,'标题1');
  assert.equal(exact.pages[0].baselinePage,2);
  assert.equal(exact.counts.titles,1);
  assert.equal(exact.counts.texts,0);
  assert(!JSON.stringify(exact).includes('隐藏客户名字'));
  assert.deepEqual(report.pages.map(p=>p.state),['matched','matched','hidden']);
  assert.equal(report.pages[0].sourcePage,2);
  assert.equal(report.pages[0].previousTitle,'标题1');
  assert.equal(report.pages[0].label,title);
  assert.equal(report.counts.titles,1);
  assert.equal(report.next,'animate');
  assert.equal(report.sha256,sha256(saved));
  assert(!JSON.stringify(report).includes('隐藏客户名字'));
  const {html,json}=await writeInspection(dir,report);
  const code=await readFile(html,'utf8');
  assert.match(code,/现场修订&lt;\/script&gt;\$&amp;&lt;img/);
  assert(!code.includes('隐藏客户名字')&&!code.includes('<script')&&!code.includes('<img'));
  assert.deepEqual(JSON.parse(await readFile(json,'utf8')),report);
  await assert.rejects(writeInspection(dir,report),{code:'EEXIST'});
  const orig=await readXml(zip,second);
  descendants(orig,NS.a,'t')[1].textContent='修改说明 <em>更新</em>';
  zip.file(second,serialize(orig));
  const textEdit=await inspectEdits(await packageBytes(zip),library,recipe,bytes);
  assert.equal(textEdit.counts.texts,1);
  assert.equal(textEdit.pages[1].text.after,'修改说明 <em>更新</em>');
  assert.equal(textEdit.pages[1].text.before,'介绍0');
  const tr=descendants(orig,NS.a,'off').find(e=>e.getAttribute('x')==='0'&&e.parentNode.localName==='xfrm'&&e.parentNode.parentNode.localName==='spPr');
  tr.setAttribute('x','22000');
  zip.file(second,serialize(orig));
  const altered=await inspectEdits(await packageBytes(zip),library,recipe);
  assert.equal(altered.pages[1].state,'review');
  assert.equal(altered.next,'review');
  assert.match(altered.pages[1].reason,/底图/);
  await assert.rejects(inspectEdits(saved,{...library,recipeSha256:'a'.repeat(64)},recipe),/配方/);
});

test('inspection distinguishes words and exponents while ignoring extra spaces and line breaks',async()=>{
  const {inspectEdits}=await import('../src/story/edits.js');
  const {bytes,library}=await sampleDeck(3);
  library.version=1;
  async function retitle(names) {
    const zip=await loadPackage(bytes);
    for(const [i,file] of (await slideFiles(zip)).entries()){
      const page=await readXml(zip,file);
      descendants(page,NS.a,'t')[0].textContent=names[i];
      zip.file(file,serialize(page));
    }
    return packageBytes(zip);
  }
  const baseline=await retitle(['A part','Area in m²','City    lights']);
  const saved=await retitle(['Apart','Area in m2','City lights']);
  const report=await inspectEdits(saved,library,undefined,baseline);
  assert.equal(report.counts.titles,2);
  assert.deepEqual(report.pages.map(p=>p.previousTitle),['A part','Area in m²',undefined]);
});

test('inspect CLI reads a saved presentation without Office, FFmpeg or a live model',async t=>{
  const dir=await temp(t),input=path.join(dir,'已 保存.pptx');
  const {library,bytes}=await sampleDeck();
  await writeFile(input,bytes);await writeFile(path.join(dir,'index.json'),JSON.stringify({...library,version:1}));
  const cmd=['scripts/word-story.mjs','inspect',input,'--output',dir];
  const call=(...args)=>runOwnedProcess(process.execPath,[...cmd,...args],{env:{...process.env,GENOFFICE_CLI:'no-office',PATH:''}});
  const result=JSON.parse((await call('--scenes',dir)).stdout);
  assert.equal(result.next,'animate');
  const compared=JSON.parse((await call('--scenes',dir,'--baseline',input)).stdout);
  assert.equal(compared.baselineSha256,sha256(bytes));
  assert.equal(result.counts.matched,2);
  assert((await readFile(input)).equals(bytes));
  assert.match(await readFile(result.html,'utf8'),/标题0/);
  await assert.rejects(call(),error=>/scenes/.test(error.stderr));
  await assert.rejects(call('--refresh'),error=>/inspect/.test(error.stderr));
  await assert.rejects(runOwnedProcess(process.execPath,['scripts/word-story.mjs','animate',input,'--refresh','--output',dir]),
    error=>/scenes/.test(error.stderr));
});


test('animate --refresh records unbound images for review before rendering and leaves both files intact',async t=>{
  const {animateWorkflow}=await import('../src/story/workflow.js');
  const {readdir}=await import('node:fs/promises');
  const dir=await temp(t),input=path.join(dir,'changed.pptx'),original=path.join(dir,'original.pptx');
  const {bytes,library}=await sampleDeck(2);
  library.version=1;
  await writeFile(original,bytes);
  const zip=await loadPackage(bytes),file=(await slideFiles(zip))[1];
  const slide=await readXml(zip,file);
  const crop=descendants(slide,NS.a,'off').find(e=>e.parentNode.parentNode.localName==='spPr');
  crop.setAttribute('y','48000');zip.file(file,serialize(slide));
  const edited=await packageBytes(zip);
  await writeFile(input,edited);
  await writeFile(path.join(dir,'index.json'),JSON.stringify(library));
  await assert.rejects(animateWorkflow(input,{scenes:dir,refresh:true,baseline:original,output:dir,mode:'video'}),/第 2 页.*inspection/);
  const run=path.join(dir,(await readdir(dir)).find(f=>f.startsWith('motion-')));
  const report=JSON.parse(await readFile(path.join(run,'inspection.json')));
  assert.deepEqual(report.pages.map(p=>p.state),['matched','review']);
  assert.equal(report.next,'review');
  assert.equal(JSON.parse(await readFile(path.join(run,'run-manifest.json'))).processes.length,0);
  assert.deepEqual(await readFile(input),edited);
  assert.deepEqual(await readFile(original),bytes);
});

test('caption carry requires explicit prior slides and cues, and rejects a wrong deck before launching Office',async t=>{
  const output=await temp(t),input=path.join(output,'另存.pptx'),captions=path.join(output,'上次.json');
  const {rehearseWorkflow,animateWorkflow}=await import('../src/story/workflow.js');
  const {captionDraft}=await import('../src/story/captions.js');
  const {bytes,library}=await sampleDeck(2);
  library.version=1;
  for(const entry of library.scenes)entry.duration=7;
  const {plan,matches}=await inspectScenes(bytes,library);
  const {timeline}=captionDraft({sourceSha256:'d'.repeat(64),plan:directPlan(plan,matches),matches});
  await writeFile(input,bytes);
  await writeFile(path.join(output,'index.json'),JSON.stringify(library));
  await writeFile(captions,JSON.stringify(timeline));
  const args={output,scenes:output,baseline:input,carryCaptions:captions};
  const check=(action,opts,regexp)=>assert.rejects(action(input,opts),regexp);
  await check(rehearseWorkflow,{...args,baseline:undefined},/--baseline/);
  await check(rehearseWorkflow,{...args,carryCaptions:undefined},/--carry-captions/);
  await check(rehearseWorkflow,{...args,captions},/--captions/);
  await check(animateWorkflow,{...args,preview:true},/--refresh/);
  await check(animateWorkflow,{...args,refresh:true},/--preview/);
  await check(rehearseWorkflow,args,/讲稿与保存的 PPTX 不匹配/);
  await check(animateWorkflow,{...args,refresh:true,mobile:true},/讲稿与保存的 PPTX 不匹配/);
  await assert.rejects(runOwnedProcess(process.execPath,['scripts/word-story.mjs','rehearse',input,
    '--output',output,'--scenes',output,'--carry-captions',captions,'--baseline',input]),
    error=>/讲稿与保存的 PPTX 不匹配/.test(error.stderr));
  const {readdir}=await import('node:fs/promises');
  const runs=(await readdir(output)).filter(x=>/^(motion|rehearse)-/.test(x));
  assert.equal(runs.length,3);
  for(const name of runs){
    const dir=path.join(output,name);
    const manifest=JSON.parse(await readFile(path.join(dir,'run-manifest.json')));
    assert.equal(manifest.processes.length,0);
    assert.equal(manifest.status,'failed');
    assert(!manifest.outputs.includes('talk.json'));
    for(const key of ['availableBytesAtStart','availableBytesAtEnd']){
      const value=manifest.storage[key];
      assert(value===null||(Number.isSafeInteger(value)&&value>=0),key);
    }
  }
  assert.deepEqual(await readFile(input),bytes);
});
