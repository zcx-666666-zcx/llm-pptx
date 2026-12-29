import path from 'node:path';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { runGenOfficeWorkflow } from '../codex-workflow.js';
import { extractWordStory, draftFromWord, sha256 } from './document.js';
import { reviewTemplate, applyReview, applyModelReview, composeGeneric, reviewedImage, planMotion, modelSchema, scenePlan } from './editorial.js';
import { directions, pictureScene } from './direction.js';
import { acquireImage, selectPhotos, imageChoices, reuseImages } from './images.js';
import { generatedArt, writeArtBrief } from './artwork.js';
import { sourceGuide } from './sources.js';
import { checkedSpecs, genericOutline, genericPage, foregroundPhoto, credit } from './layout.js';
import { photoScene,readingPlate } from './canvas.js';
import { directedScene } from './visuals.js';
import { createFrames, motionBudget, needsRebudget } from './video.js';
import { animateStory, directPlan, inspectScenes } from './motion.js';
import { inspectDeck, compareRenders, verifyEdit, motionSheets } from './qa.js';
import { makePortrait } from './portrait.js';
import { makePreview, mobilePreview } from './preview.js';
import { auditVisuals } from './quality.js';
import { ensureTables } from './tables.js';
import { chartUpdate,replacePosters } from './rechart.js';
import { bindRecipe,posterGuard } from './posters.js';
import { isDeepStrictEqual } from 'node:util';
import { loadProposal, examineProposal, promptFor, auditStructure } from './reviews.js';
import { writePlayer } from './player.js';
import { writeStartPage } from './outputs.js';
import { inspectSaved,writeInspection } from './edits.js';
import {audienceZip,audienceCredits} from './audience.js';
import { carryCaptions, renderedPages } from './carry.js';
import { captionDraft, loadCaptions, rehearsal, saveCaptions } from './captions.js';
import { artifacts, inRun, officeCLI, readJSON, two, writeJSON } from './run.js';
import { sampleHash, storyDraft, authorPage, outlineFor, timing } from '../../examples/starlink-film/story.js';
import { example, starlinkLibrary, loopProfile, layout } from '../../examples/starlink-film/library.js';
import { loadMaps } from '../../examples/starlink-film/planet.js';
import { makeScene } from '../../examples/starlink-film/scenes.js';

export const exampleWord = path.join(example, '星链.docx');

async function sourceOf(file) {
  if (path.extname(file).toLowerCase() !== '.docx') throw Error('请选择 .docx 格式的 Word 文档');
  if ((await stat(file)).size > 30 * 1024 * 1024) throw Error('Word 文件超过 30 MiB');
  return extractWordStory(await readFile(file));
}

async function extract(run, input, options) {
  const source = await sourceOf(input);
  const draft = draftFromWord(source, { maxPages: options.maxPages });
  const document = path.join(run.dir, 'document.json'), summary = path.join(run.dir, 'summary.json');
  const review = path.join(run.dir, 'review.json');
  const schema = path.join(run.dir, 'review.schema.json');
  const prompt = path.join(run.dir, 'review-prompt.md');
  await writeFile(prompt,promptFor(source),{flag:'wx',mode:0o600});
  await writeJSON(document, { ...source, pictures: source.pictures.map(({ buffer, ...rest }) => rest) });
  await writeJSON(summary, draft);
  await writeJSON(review, reviewTemplate(draft));
  await writeJSON(schema, modelSchema(source));
  return { source, draft, files: { document, summary, review, schema, prompt } };
}

async function writePlan(run, draft) {
  const output = path.join(run.dir, 'motion-plan.json');
  await writeJSON(output, scenePlan(draft));
  return output;
}

export async function extractWorkflow(file, options = {}) {
  const input = path.resolve(file);
  return inRun('word-extract', { input }, async run => {
    const { source, draft, files } = await extract(run, input, options);
    const directed=planMotion(draft,source);
    const motionPlan = await writePlan(run, directed);
    const illustrations=await writeArtBrief(run,directed);
    return { ...files, motionPlan, illustrations, blocks: source.blocks.length, images: source.pictures.length, pages: draft.pages.length, warnings: draft.warnings };
  }, { output: options.output });
}

// No renderer, credentials, remote fetches or file references in this stage.
// Copy the validated data so later edits to a model's reply do not affect it.
export async function checkWorkflow(file, options = {}) {
  if (!options.review) throw Error('需要 --review 指定待校对的 JSON 文件');
  const input = path.resolve(file), review = path.resolve(options.review);
  return inRun('word-check', {input, review}, async run => {
    const source = await sourceOf(input);
    const {data} = await loadProposal(review);
    const directed = planMotion(applyModelReview(source, data), source);
    const structure=auditStructure(source,directed,options);
    const motionPlan = await writePlan(run, directed);
    const accepted = path.join(run.dir, 'accepted-review.json');
    await writeJSON(accepted, data);
    const illustrations=await writeArtBrief(run,directed);
    return {accepted, motionPlan, illustrations, structure, sourceSha256: source.sha256, pages: directed.pages.length,
      seconds: scenePlan(directed).seconds, warnings: directed.warnings};
  }, { output: options.output });
}

// Give competing model replies exactly the same evidence and validators.
// A rejected candidate cannot suppress the other results or be rendered.
export async function compareWorkflow(file, options={}) {
  const input=path.resolve(file);
  if(!Array.isArray(options.candidates) || options.candidates.length<2 || options.candidates.length>8)
    throw Error('请用 --candidate 分别指定 2 至 8 份审校稿');
  const files=options.candidates.map(f=>path.resolve(f));
  return inRun('word-compare',{input,candidates:files},async run=>{
    const source=await sourceOf(input);
    const candidates=[];
    for(const [i,proposal] of files.entries()) {
      const item={id:i+1,file:path.basename(proposal)};
      let result,data;
      try {
        const loaded=await loadProposal(proposal);
        item.sha256=loaded.digest;
        data=loaded.data;
        result=examineProposal(source,data,options);
      } catch(error) {
        candidates.push({...item,valid:false,error:error.message.slice(0,1600)});
        continue;
      }
      const accepted='accepted-'+two(i+1)+'.json',motion='motion-'+two(i+1)+'.json';
      await writeJSON(path.join(run.dir,accepted),data);
      await writeJSON(path.join(run.dir,motion),result.plan);
      candidates.push({...item,valid:true,accepted,motion,...result.summary});
    }
    const report={sourceSha256:source.sha256,strict:!!options.strict,validCount:candidates.filter(c=>c.valid).length,candidates,
      scope:'离线核对文档摘要、段落、量值、页数和镜头。外部资料与改写的真实性仍需人工复核。'};
    await writeJSON(path.join(run.dir,'comparison.json'),report);
    return report;
  },{output:options.output});
}

// Store local, fingerprinted render inputs with the scene library. The second
// stage can start days later in a different folder, without re-fetching images,
// uploading the deck or needing the original Word file to remain open.
export async function storeRecipe(dir, draft, assets, sample) {
  const out = path.join(dir, 'art');
  await mkdir(out);
  const art = {};
  for (const [key, info] of Object.entries(assets)) {
    if (!info) continue;
    const bytes = await readFile(info.file);
    if (sha256(bytes) !== info.sha256) throw Error('画稿素材在生成期间发生了变化');
    const name = info.sha256 + '.bin';
    if (!Object.values(art).includes(name)) await writeFile(path.join(out, name), bytes, { flag: 'wx', mode: 0o600 });
    art[key] = name;
  }
  const pages = draft.pages.map(({ id, variant, scene, phase, duration, title, body, flow, motion, series, theme, weather, dial, vignette }) =>
    ({ id, variant, scene, phase, duration, title, body, flow, motion, series, theme, weather, dial, vignette }));
  const recipe={ version: 1, sample, sourceSha256: draft.sourceSha256, art, pages };
  await writeJSON(path.join(dir, 'recipe.json'),recipe);
  await bindRecipe(dir,recipe);
}

function ordinaryScene(page, assets, maps) {
  if (pictureScene(page.motion?.kind)) return photoScene(page, assets[page.id]?.file);
  if (!Object.hasOwn(directions, page.motion.kind) || page.variant !== page.motion.kind || page.scene !== 'word-' + page.variant)
    throw Error('场景和版式不一致');
  return directedScene(page, assets, maps);
}

export async function restoreRecipe(dir, original, run={state:{}}) {
  const recipe = await readJSON(path.join(dir, 'recipe.json'));
  const posters={records:original.scenes,verify:posterGuard(run,dir,original,recipe)};
  if(Object.hasOwn(original,'recipeSha256'))posters.from=dir;
  const { sample, art, pages } = recipe;
  if (recipe.version !== 1 || !pages?.length || pages.length > 60 || pages.length !== original.scenes.length ||
      pages.some((p, i) => p.id !== i + 1 || !Number.isFinite(p.phase) || p.scene !== original.scenes[i].scene ||
        !Number.isInteger(p.duration) || p.duration < 2 || p.duration > 12) ||
      (sample && (recipe.sourceSha256 !== sampleHash || pages.some((p, i) => layout[i]?.scene !== p.scene)))) {
    throw Error('静态场景记录和原始文稿不一致');
  }
  const assets = Object.create(null);
  for (const [id, name] of Object.entries(art)) {
    if (!/^[0-9a-f]{64}\.bin$/.test(name)) throw Error('画稿中的图片地址不受支持');
    const file = path.join(dir, 'art', name);
    if ((await stat(file)).size > 15 * 1024 * 1024 || sha256(await readFile(file)) !== name.slice(0, 64)) throw Error('素材有变，请检查图片');
    assets[id] = { file, sha256: name.slice(0, 64) };
  }
  const maps = sample || assets.day && assets.night && assets.clouds ? await loadMaps(assets) : null;
  return { sample, pages, assets, posters, sourceSha256: recipe.sourceSha256, scene: sample ? page => makeScene(page.scene, maps, assets) :
    page => ordinaryScene(page, assets, maps) };
}

async function buildGeneric(run, source, draft, options) {
  draft = planMotion(draft, source);
  auditStructure(source,draft,options);
  const library = await readJSON(path.join(example, 'assets.json'));
  const catalog = {}, cache = path.join(artifacts, '.image-cache');
  const overrides = options.reuseImages ? await reuseImages(draft, await readJSON(options.reuseImages), cache) : new Map();
  if (options.artDir) {
    const {selected,warnings}=await generatedArt(draft,options.artDir);
    for(const [id,image] of selected) {
      if(overrides.has(id))throw Error('第 '+id+' 页同时指定了已选网络图片和生成图片，请保留一种');
      overrides.set(id,image);
    }
    draft.warnings=[...draft.warnings,...warnings];
  }
  for (const page of draft.pages) {
    if (page.art) overrides.set(page.id, await reviewedImage(page.art, path.dirname(options.review)));
    if (!page.imageId) continue;
    const item = library[page.imageId];
    if (!item?.sha256 || !item?.url) throw Error('没有对应的已核对素材 ' + page.imageId);
    const asset = { ...await acquireImage(item, cache, { offline: !options.online }), origin: 'catalog' };
    if (page.motion.kind === 'launch') {
      // The archival shot stays independently editable. The long exposure
      // is a background with its own credit, never the purported same event.
      catalog.launch = asset;
      page.backgroundKeys = ['launch'];
      page.backgroundCredits = [credit(asset)];
    } else overrides.set(page.id,asset);
  }
  const photos = await selectPhotos(draft, source, path.join(run.dir, 'images'), {
    online: options.online, cacheDir: path.join(artifacts, '.image-cache'), overrides, library:options.library
  });
  const choices = imageChoices(draft, photos.records);
  const candidateReview = photos.selections.length ? path.join(run.dir,'images','selection.json') : undefined;
  if (candidateReview) await writeJSON(candidateReview,{version:1,selections:photos.selections});
  const imageLock = choices.choices.length ? path.join(run.dir,'image-lock.json') : undefined;
  if (imageLock) await writeJSON(imageLock,choices);
  const composed = composeGeneric(draft, photos);
  if(composed.pages.some(p=>['gears','rack','belt','crank'].includes(p.variant)))
    for(const page of composed.pages)if(['cover','closing'].includes(page.variant))page.theme='workshop';
  if(options.theme==='warm'){
    composed.theme='warm';
    for(const page of composed.pages)if(pictureScene(page.motion?.kind) || ['route','paired','agenda','bars'].includes(page.variant))page.theme='warm';
    for(const page of composed.pages)if(readingPlate(page))page.vignette='reading';
  }
  const assets = Object.fromEntries(photos.records.map(item => [item.page, item.more.length
    ? { ...item.asset, additional: item.more } : item.asset]));
  Object.assign(assets, catalog);
  // A Word image keeps its original provenance if it has an exact catalog
  // match. Unknown photos are never silently assigned to the sample.
  for (const {asset} of photos.records) {
    if (asset?.origin !== 'docx') continue;
    const entry = Object.values(library).find(item => item.sha256 === asset.sha256);
    if (entry) Object.assign(asset, entry, { part: asset.source, origin:'docx' });
  }
  // Daylight, city lights and clouds are general-purpose maps. No subject
  // photos, sample copy or speaker notes are imported without a request.
  let maps;
  const worlds = composed.pages.filter(p => directions[p.motion.kind]?.maps);
  if (worlds.length) {
    const textures = {};
    try {
      for (const key of ['day','night','clouds']) {
        textures[key] = await acquireImage(library[key],path.join(artifacts,'.image-cache'),{offline:!options.online});
      }
      maps = await loadMaps(textures);
      Object.assign(assets,textures);
      for (const page of worlds) {
        page.textureKeys = Object.keys(textures);
        page.textureCredits = Object.values(textures).map(credit);
      }
    } catch (error) {
      composed.warnings.push('未能载入完整地球纹理，使用离线轨道示意。' + error.message);
    }
  }
  // Keep foreground photos individually movable in PowerPoint. Only the
  // motion background is rasterized, never the gallery or its text.
  const forSlide = async (item, name) => {
    const image = await loadImage(await readFile(item.file));
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    const c = createCanvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#F2F5F6';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(image, 0, 0, c.width, c.height);
    const file = path.join(run.dir, 'images', 'editable-' + name + '.jpg');
    await writeFile(file, c.toBuffer('image/jpeg', 92), { flag: 'wx', mode: 0o600 });
    return { ...item, file, width: c.width, height: c.height };
  };
  for (const page of composed.pages) {
    if (!foregroundPhoto(page.variant)) continue;
    const record = photos.records[page.id - 1];
    if (!record.asset) continue;
    record.asset = await forSlide(record.asset, two(page.id));
    for (const [i, asset] of record.more.entries()) record.more[i] = await forSlide(asset, two(page.id) + '-' + (i + 2));
  }
  await writeJSON(path.join(run.dir, 'assets.json'), assets);
  const record = p => photos.records[p.id - 1];
  return { draft: composed, assets, imageLock, candidateReview,
    scene: page => ordinaryScene(page, assets, maps),
    outline: p => genericOutline(p, record(p)), author: p => genericPage(p, record(p)) };
}

export function resolveAuthoring(source, extracted, options) {
  if (options.generic || options.classic || options.review || options.artDir || source.sha256 !== sampleHash ||
      extracted.pages.length !== layout.length) return options;
  return {...options, review:path.join(example,'showcase.json'), showcase:true,
    online:Boolean(options.online || options.demo && !options.offline)};
}

async function prepare(run, source, extracted, options) {
  const sample = !options.generic && !options.review && !options.artDir && source.sha256 === sampleHash && extracted.pages.length === layout.length;
  if (!sample) {
    const draft = !options.review ? extracted : options.strict
      ? applyModelReview(source,(await loadProposal(options.review)).data)
      : applyReview(source,await readJSON(options.review));
    return { sample, ...await buildGeneric(run, source, draft, options) };
  }
  const { assets, scene } = await starlinkLibrary(run, source, {
    offline: options.offline || (!options.demo && !options.online)
  });
  return { sample, draft: storyDraft(extracted), assets, scene, outline: outlineFor, author: p => authorPage(p, assets) };
}

function profileFor(n, sample) {
  if (sample) return loopProfile;
  const width = n > 36 ? 640 : n > 18 ? 800 : 1024;
  return p => {
    if (!pictureScene(p.motion?.kind)) {
      const full = n <= 12;
      return {width: full ? 1024 : Math.min(width,800), fps:full ? 20 : 16, tolerance: p.variant === 'phased' ? 12 : 8};
    }
    return {width, fps: n > 24 ? 14 : 18, tolerance: 7};
  };
}

async function preparePlayback(run, from, { preview, mode }, inputBytes) {
  const initial = await readJSON(path.join(from, 'index.json'));
  if (!initial.scenes?.length || initial.scenes.length > 60) throw Error('需要包含 1 至 60 页的场景库');
  const sample = initial.scenes.length === layout.length && initial.scenes.every((entry, i) => entry.scene === layout[i].scene);
  const wantVideo = preview || mode === 'video';
  const wantLoops = !['native', 'video'].includes(mode);
  if (initial.scenes.every(record => (!wantVideo || record.clip) && (!wantLoops || record.loop))) {
    if (!wantLoops || sample || !needsRebudget(initial.scenes,inputBytes)) return { directory: from, sample };
    const available=await stat(path.join(from,'recipe.json')).catch(error=>{
      if (error.code!=='ENOENT') throw error;
    });
    // Old complete libraries shipped without a recipe. A shorter edited
    // deck may still fit, so let the serializer check the actual selection.
    if (!available?.isFile()) return { directory: from, sample };
    run.state.warnings.push('静态稿和已有动图接近容量上限，已用本地场景重新分配动图容量');
  }
  const recipe = await restoreRecipe(from, initial,run);
  const directory = await createFrames(run, recipe.pages, recipe.scene, {
    posters:recipe.posters,loops: wantLoops, video: wantVideo, profile: profileFor(recipe.pages.length, recipe.sample),
    budget: wantLoops && !recipe.sample ? motionBudget(inputBytes) : undefined
  });
  const built = await readJSON(path.join(directory, 'index.json'));
  if (built.scenes.some((s, i) => s.sha256 !== initial.scenes[i].sha256)) throw Error('底图不能由当前场景复现，请保留已保存稿并检查素材或渲染器版本');
  // Even a full library can be reused after an increase in static file size.
  await storeRecipe(directory, recipe, recipe.assets, recipe.sample);
  return { directory, sample: recipe.sample };
}


async function planTalk(input,scenes,custom,options) {
  if(!scenes)throw Error('请用 --scenes 指定与静态稿匹配的场景目录');
  if(path.extname(input).toLowerCase()!=='.pptx' || (await stat(input)).size>30*1024*1024)
    throw Error('请选择 30 MiB 以内的 PPTX');
  const bytes=await readFile(input);
  const index=await readFile(path.join(scenes,'index.json'));
  const library=JSON.parse(index.toString('utf8'));
  const {matches,plan}=await inspectScenes(bytes,library);
  const classic=library.scenes.length===layout.length && library.scenes.every((e,i)=>e.scene===layout[i].scene);
  const deck={sourceSha256:sha256(bytes),plan:directPlan(plan,matches,classic?timing:undefined),matches};
  const initial=captionDraft(deck,options);
  const info={deck,librarySha256:sha256(index),count:matches.length};
  if(custom)return {...info,timeline:await loadCaptions(custom,initial.timeline),warnings:[],marks:initial.marks};
  return {...info,...initial};
}

function checkCarry(options,animate=false) {
  const {baseline,baselineScenes,carryCaptions:previous,captions,scenes}=options;
  if(previous===undefined){
    if(baselineScenes!==undefined || (!animate && baseline!==undefined))
      throw Error('对照上次的讲稿时请指定 --carry-captions 和 --baseline');
    return;
  }
  if(!previous.trim()||!baseline?.trim()||!scenes?.trim())
    throw Error('迁移讲稿需要 --baseline 上次稿、--carry-captions 上次讲稿和 --scenes 场景目录');
  if(captions!==undefined)throw Error('请在 --captions 与 --carry-captions 中选择一种讲稿来源');
  if(animate&&!options.refresh)throw Error('迁移讲稿并制作影片时请同时使用 --refresh');
  if(animate&&!(options.preview||options.mobile||options.vertical||options.audience))
    throw Error('迁移讲稿并制作影片时请同时使用 --preview、--mobile 或 --vertical');
  if(baselineScenes!==undefined&&(animate||!baselineScenes.trim()))
    throw Error('--baseline-scenes 仅用于 rehearse，请提供有效的旧场景目录');
}

async function previousTalk(run,options) {
  if(!options.carryCaptions)return;
  const file=path.resolve(options.baseline),scenes=options.baselineScenes||options.scenes;
  const {timeline,count,deck,librarySha256}=await planTalk(file,scenes,options.carryCaptions);
  const confirm=async()=>{
    if(sha256(await readFile(file))!==timeline.sourceSha256 ||
        sha256(await readFile(path.join(scenes,'index.json')))!==librarySha256 ||
        !isDeepStrictEqual(await loadCaptions(options.carryCaptions,timeline),timeline))
      throw Error('上次稿、场景或讲稿在制作期间发生了变化，请重新检查');
  };
  const qa=await inspectDeck(run,file,'baseline',count);
  await confirm();
  return {timeline,deck,frames:await renderedPages(qa),confirm};
}

async function reviewTalk(run,prior,draft,deck,qa) {
  if(!prior)return draft;
  const {timeline,review,alternatives}=carryCaptions(prior,{timeline:draft.timeline,deck,frames:await renderedPages(qa)});
  await prior.confirm();
  const report=path.join(run.dir,'caption-review.json');
  await writeJSON(report,review);
  const {counts}=review;
  const captionReview={report,counts};
  run.state.captionReview=captionReview;
  const kept=new Set(review.pages.filter(p=>p.reason==='same').map(p=>p.page));
  const warnings=draft.warnings.filter(w=>!kept.has(w.slide));
  warnings.push({message:'沿用 '+counts.kept+' 页的 '+counts.keptCues+' 句讲稿，重拟 '+counts.drafted+
    ' 页。请核对改动页、跨页引用和衔接。排练页可能含上次稿的内容，仅供作者使用。'});
  return {...draft,timeline,warnings,captionReview,carry:{review,alternatives}};
}

export async function rehearseWorkflow(file,options={}) {
  const input=path.resolve(file);
  checkCarry(options);
  return inRun('rehearse',{input,...options},async run=>{
    const draft=await planTalk(input,options.scenes,options.captions);
    const prior=await previousTalk(run,options);
    const qa=await inspectDeck(run,input,'static',draft.count);
    if(sha256(await readFile(input))!==draft.timeline.sourceSha256 ||
        sha256(await readFile(path.join(options.scenes,'index.json')))!==draft.librarySha256)
      throw Error('排练准备期间静态稿或场景有变动，请另存后重新生成');
    const {timeline,warnings,marks,captionReview,carry}=await reviewTalk(run,prior,draft,draft.deck,qa);
    const captions=await saveCaptions(run.dir,timeline);
    const editor=await rehearsal(run.dir,timeline,qa,{warnings,marks,carry});
    return {captions,rehearsal:editor,grid:qa.grid,warnings,captionReview};
  },{output:options.output});
}

async function finish(run, input, options, knownStatic, revision) {
  if(options.credits && !options.audience)throw Error('--credits 仅用于 --audience 观众包');
  if(options.audience)options={...options,mobile:true};
  const credits=await audienceCredits(options.credits);
  if (options.mobile || options.vertical) options = {...options,preview:true};
  const requested = options.scenes && path.resolve(options.scenes);
  const mode = options.mode || (requested ? 'loops' : 'native');
  if (!requested && (mode !== 'native' || options.preview)) throw Error('连续画面或视频预览需要 --scenes 指向同一套场景库');
  const inputBytes = (await stat(input)).size;
  if (inputBytes > 30 * 1024 * 1024) throw Error('PPTX 文件超过 30 MiB，请分卷处理');
  const fingerprint = sha256(await readFile(input));
  if (revision && fingerprint!==revision.expected) throw Error('检查后保存稿发生变化，请重新运行');
  if(options.captions && !options.preview)throw Error('导入讲稿时请同时选择 --preview、--mobile 或 --vertical');
  const custom=options.captions && (await planTalk(input,requested,options.captions)).timeline;
  const source = requested ? await preparePlayback(run, requested, { ...options, mode }, inputBytes) : {};
  const deck = await animateStory(run, input, source.directory, { timing: source.sample ? timing : undefined, mode, fingerprint });
  const n = deck.plan.slides.length;
  const staticQA = knownStatic ?? await inspectDeck(run, deck.static, 'static', n);
  const nativeQA = await inspectDeck(run, deck.animated, 'native', n);
  const filmQA = deck.film === deck.animated ? nativeQA : await inspectDeck(run, deck.film, 'dynamic', n);
  const deviations = await compareRenders(staticQA, filmQA, deck.plan);
  await writeJSON(path.join(run.dir, 'render-comparison.json'), deviations);
  const warnings = [...(revision?.warnings??[]), ...deck.warnings, ...run.state.warnings];
  for (const m of deck.matches) {
    if (m.reason && !warnings.some(w=>w.slide===m.page && w.message===m.reason)) warnings.push({ slide:m.page,message:m.reason });
  }
  for (const m of deck.preserved) warnings.push({ slide: m.page, message: m.preserved + '，保留原样' });
  if (filmQA.counts.warning) warnings.push({ message: `动态稿有 ${filmQA.counts.warning} 条版面提醒，逐项记录在 ${filmQA.directory}/audit.json` });
  const canPreview = deck.matches.some(m => m.target) &&
    deck.matches.every(m => m.preserved === '隐藏页' || m.target && m.record.clip);
  if(revision?.prior&&!canPreview)throw Error('部分可见页缺少可验证的连续镜头，未迁移讲稿');
  const editChecks = {};
  if(revision?.edit){
    const {readback,sameMedia,pageStructureUnchanged}=revision.edit;
    editChecks.static={readback,sameMedia,pageStructureUnchanged};
  }
  if (deck.plan.slides.some(s=>s.objects.some(o=>o.type==='sp' && o.text?.trim()))) {
    const copies = {native:deck.animated};
    if (!knownStatic) copies.static=deck.static;
    if (deck.animated!==deck.film) copies.dynamic=deck.film;
    for (const [label,file] of Object.entries(copies)) {
      const check = await verifyEdit(run,file,'edit-'+label);
      const {readback,sameMedia,pageStructureUnchanged}=check;
      editChecks[label]={readback,sameMedia,pageStructureUnchanged};
      if (!sameMedia || !pageStructureUnchanged) warnings.push({message:label+' 副本另存时媒体或页面结构发生变化，请查看编辑核验报告'});
    }
  }
  let video, player, sampled, mobileVideo, mobilePlayer, verticalVideo, captions, editor, audience;
  if (options.preview) {
    if (canPreview) {
      const draft=captionDraft(deck);
      const talk=custom?{timeline:custom,warnings:[],marks:draft.marks}:
        await reviewTalk(run,revision?.prior,draft,deck,staticQA);
      if(talk.captionReview)revision.extra.captionReview=talk.captionReview;
      if(talk.timeline.sourceSha256!==deck.sourceSha256)throw Error('讲稿和静态稿没有对齐');
      warnings.push(...talk.warnings);
      const {timeline}=talk;
      const preview = await makePreview(run, source.directory, deck);
      video = preview.file;
      captions=await saveCaptions(run.dir,timeline,preview,options);
      let rehearsalPreview=preview;
      player = await writePlayer(run.dir, source.directory, deck, preview, staticQA,{timeline});
      if (options.mobile) {
        const {report,compact} = await mobilePreview(run,source.directory,preview);
        mobileVideo = report.file;
        rehearsalPreview=report;
        mobilePlayer = await writePlayer(run.dir,source.directory,deck,preview,staticQA,{compact,timeline});
        await writeJSON(path.join(run.dir,'preview-mobile.json'),report);
      }
      editor=await rehearsal(run.dir,timeline,staticQA,{warnings:talk.warnings,marks:talk.marks,preview:rehearsalPreview,carry:talk.carry});
      if (options.vertical)verticalVideo=(await makePortrait(run,source.directory,deck,preview,timeline)).file;
      if(options.audience){
        audience=await audienceZip(run.dir,{vertical:!!verticalVideo,credits});
        if(!credits)warnings.push({message:'观众包未附署名文件。转发前请核对图像与文字的授权和署名，可用 --credits 加入已检查的说明。'});
      }
      if (deck.mode==='loops') {
        sampled=await motionSheets(run.dir,deck);
        warnings.push(...sampled.warnings);
      }
    }
    else warnings.push({ message: '存在自有动画或没有匹配底图的页面，未用旧素材生成有误的连续预览，动态 PPTX 已保存' });
  }
  const native = deck.native;
  if(revision?.prior)await revision.prior.confirm();
  if(revision)await revision.confirm();
  const result = {
    ...revision?.extra,
    static: deck.static, dynamic: deck.film, native: deck.animated, mode: deck.mode, video, player, mobileVideo, mobilePlayer,
    verticalVideo, captions, rehearsal:editor, audience,
    scenes: source.directory, originalScenes: requested, mediaReuse:run.state.mediaReuse, plan: native.planPath, checks: path.join(run.dir, 'film-verification.json'),
    verification: { pages: n, editChecks, motionLayers: deck.media.length, nativeObjects: native.report.animatedObjects,
      skipped: native.report.skippedSlides, structure: deck.structural, staticLayout: staticQA.counts, dynamicLayout: filmQA.counts,
      staticGrid: staticQA.grid, dynamicGrid: filmQA.grid, sampled, playback: deck.actualPlayback }, warnings
  };
  // A nested make run links its authored and animated files from one page
  // in the parent directory, never via ../ references in the subdirectory.
  if(!knownStatic||revision)result.entry=await writeStartPage(run.dir,result,{
    files:staticQA.files,slides:deck.plan.slides,timeline:captions&&await readJSON(captions.json)
  });
  await writeJSON(path.join(run.dir, 'result.json'), result);
  return result;
}

// An explicit authoring pass, never implicit in animate. Only redraw data
// backgrounds. All XML (including notes, slide order, edits and animation
// timelines) stays byte-for-byte the author's. The new library is separate.
export async function refreshWorkflow(file,options={}) {
  return refreshPass(file,options);
}

async function refreshPass(file,options,revision) {
  if(!options.scenes)throw Error('刷新表格需要用 --scenes 指定与手改稿匹配的场景目录');
  const input=path.resolve(file),from=path.resolve(options.scenes);
  if(path.extname(input).toLowerCase()!=='.pptx' || (await stat(input)).size>30*1024*1024)
    throw Error('请指定不超过 30 MiB 的静态 PPTX');
  return inRun('refresh',{input,scenes:from},async run=>{
    const bytes=await readFile(input),original=await readJSON(path.join(from,'index.json'));
    if(revision && (sha256(bytes)!==revision.sha256 || sha256(JSON.stringify(original))!==revision.librarySha256))
      throw Error('手改稿或场景索引在检查后发生变化，请重新检查');
    if(original.version!==1 || !original.scenes?.length || original.scenes.length>60)throw Error('无效的场景目录');
    const {matches,plan}=await inspectScenes(bytes,original,{inspectData:true});
    const pending=matches.filter(m=>m.changedTable);
    if(matches.some(m=>m.reason && !m.changedTable))throw Error('原版式或插图已经变化，需逐页复核后重建');
    if(!pending.length)throw Error('没有可刷新的数值变化。请核对场景目录、原生表格和底图，文字微调可直接用 animate');
    const recipe=await restoreRecipe(from,original,run);
    const changes=[],log=[],seen=new Set();
    for(const item of pending){
      const {part,record,rows,box}=item.changedTable;
      const p=recipe.pages[record.page-1];
      if(!p || seen.has(p.id) || !isDeepStrictEqual(p.series,record.series) || original.scenes[p.id-1]!==record)
        throw Error('原始表格和场景配方不匹配或同一底图被重复使用');
      const paint=await recipe.scene(p);
      await recipe.posters.verify(p.id,paint(record.phase).toBuffer('image/jpeg',94),record.phase);
      let changed;
      try { changed=chartUpdate(record,rows,box,plan.size,plan.slides[item.page-1].objects); }
      catch(error){throw Error('第 '+item.page+' 页，'+error.message);}
      seen.add(p.id);
      p.series=changed.series;
      changes.push({part,file:item.file,record});
      log.push({page:item.page,sourcePage:p.id,kind:p.variant,cells:changed.changes});
    }
    const scenes=await createFrames(run,recipe.pages,recipe.scene,{posters:{...recipe.posters,changed:seen},retainMedia:true});
    const next=await readJSON(path.join(scenes,'index.json'));
    if(next.scenes.some((r,i)=>!seen.has(r.page) && r.sha256!==original.scenes[i].sha256))
      throw Error('未修改页的底图无法复现，已停止刷新');
    await storeRecipe(scenes,recipe,recipe.assets,false);
    const updated=await replacePosters(bytes,changes,scenes,next.scenes);
    const current=await inspectScenes(updated,next);
    for(const m of matches){
      const saved=current.matches[m.page-1];
      if (m.changedTable ? !saved?.target || !isDeepStrictEqual(saved.table?.rows,m.changedTable.rows) :
          m.target!==saved?.target || m.preserved!==saved?.preserved)
        throw Error('第 '+m.page+' 页回读时表格或背景匹配失败');
    }
    if(!(await readFile(input)).equals(bytes))throw Error('手改稿在刷新过程中发生变化，请保存后重试');
    const result=path.join(run.dir,'refreshed.pptx');
    await writeFile(result,updated,{flag:'wx',mode:0o600});
    const qa=await inspectDeck(run,result,'static',plan.slides.length);
    const edit=await verifyEdit(run,result);
    const report=path.join(run.dir,'data-changes.json');
    const proof={inputSha256:sha256(bytes),sha256:sha256(updated),changes:log,
      preserved:matches.filter(m=>m.preserved).map(m=>({page:m.page,reason:m.preserved}))};
    await writeJSON(report,proof);
    const talk=await planTalk(result,scenes,undefined,{optional:true});
    const warnings=[...talk.warnings,...run.state.warnings.map(message=>({message})),{message:'只重画了图表。请核对标题、正文、备注和数据结论，重新审校讲稿。'}];
    if(!edit.sameMedia || !edit.pageStructureUnchanged)warnings.push({message:'GenOffice 另存时媒体或几何发生变化，请核对编辑报告'});
    let captions,editor;
    if(talk.timeline){
      captions=await saveCaptions(run.dir,talk.timeline);
      editor=await rehearsal(run.dir,talk.timeline,qa,{marks:talk.marks,warnings});
    }
    const saved={static:result,scenes,report,...proof,mediaReuse:run.state.mediaReuse,staticGrid:qa.grid,layout:qa.counts,
      editReadback:edit.readback,captions,rehearsal:editor,warnings};
    saved.entry=await writeStartPage(run.dir,saved,{files:qa.files,slides:plan.slides,timeline:talk.timeline});
    return revision ? {saved,qa,edit} : saved;
  },{output:options.output,lease:revision?.lease});
}

// Explicit opt-in only. Both phases use the same build lease. An author can
// always stop at the nested, independent refreshed draft and its audit.
async function continueSaved(run,input,options) {
  const report=await inspectSaved(input,options.scenes,options.baseline);
  const files=await writeInspection(run.dir,report);
  const {next,counts}=report;
  const inspection={...files,next,counts};
  run.state.inspection=inspection;
  await run.log();
  if(next==='review') {
    const pages=report.pages.filter(p=>p.state==='review');
    throw Error('请先核对第 '+pages.map(p=>p.page).join('、')+' 页。'+pages[0].reason+' 详见 '+files.html);
  }
  const confirm=async()=>{
    const again=await inspectSaved(input,options.scenes,options.baseline);
    if(!isDeepStrictEqual(again,report)) throw Error('手改稿、对照稿或场景配方已变化，请按最后保存的文件重新检查');
  };
  if(options.carryCaptions&&!report.continuous)throw Error('需要每张可见页都能匹配场景才可迁移讲稿，请核对 '+files.html);
  const prior=await previousTalk(run,options);
  const state={confirm,expected:report.sha256,extra:{inspection},prior};
  if(next!=='refresh')return finish(run,input,options,undefined,state);

  const {dir,saved,qa,edit}=await refreshPass(input,{scenes:options.scenes,output:run.dir},
    {lease:run.lease,sha256:report.sha256,librarySha256:report.librarySha256});
  const expected=report.pages.filter(p=>p.state==='refresh');
  if(expected.length!==saved.changes.length || saved.changes.some((change,i)=>
    change.page!==expected[i].page || change.sourcePage!==expected[i].sourcePage ||
    !isDeepStrictEqual(change.cells,expected[i].cells))) throw Error('刷新结果与改稿检查不符，请核对新静态稿');
  await confirm();
  state.expected=saved.sha256;
  state.edit=edit;
  state.warnings=saved.warnings;
  state.extra.refresh={dir,entry:saved.entry,static:saved.static,scenes:saved.scenes,report:saved.report,
    inputSha256:saved.inputSha256,sha256:saved.sha256,changes:saved.changes,mediaReuse:saved.mediaReuse};
  run.state.refreshed=saved.static;
  await run.log();
  process.stderr.write('已更新图表，静态副本 '+saved.static+'\n');
  return finish(run,saved.static,{...options,scenes:saved.scenes},qa,state);
}

export async function animateWorkflow(file, options = {}) {
  const input = path.resolve(file);
  if (path.extname(input).toLowerCase() !== '.pptx') throw Error('请指定已保存的 .pptx 文件');
  checkCarry(options,true);
  if(options.baseline&&!options.refresh)throw Error('animate 比较上次稿件时请使用 --refresh');
  return inRun('motion', { input, ...options }, run => options.refresh
    ? continueSaved(run,input,options) : finish(run,input,options), { output: options.output });
}

export async function makeWorkflow(file, options = {}) {
  const input = path.resolve(file);
  if (options.online && options.offline) throw Error('不能同时启用在线和离线模式');
  return inRun('word-story', { input, ...options }, async run => {
    process.stderr.write('工作目录 ' + run.dir + '\n');
    const { source, draft: extracted, files } = await extract(run, input, options);
    const treatment = resolveAuthoring(source, extracted, options);
    const { sample, draft, assets, scene, outline, author, imageLock, candidateReview } = await prepare(run, source, extracted, treatment);
    await writeJSON(path.join(run.dir, 'story.json'), draft);
    const motionPlan = await writePlan(run, draft);
    // Preserve relative artwork references in the original working copy.
    const activeReview = treatment.review ? path.resolve(treatment.review) : undefined;
    const sources = path.join(run.dir, 'sources.md');
    await writeFile(sources, sourceGuide(draft, assets), { flag: 'wx', mode: 0o600 });
    const scenes = await createFrames(run, draft.pages, scene);
    await storeRecipe(scenes, draft, assets, sample);
    const spec = await checkedSpecs(run, { draft, outlineFor: outline, authorPage: author, scenes });
    const library = await readJSON(path.join(scenes, 'index.json'));
    const generated = await runGenOfficeWorkflow({ ...spec, outputRoot: run.dir, cliPath: officeCLI(),
      checkTables:bytes=>ensureTables(bytes,spec.spec,draft.pages.length),
      lease: run.lease, planForSource: async bytes => {
        const { plan, matches } = await inspectScenes(bytes, library);
        return directPlan(plan, matches, sample ? timing : undefined);
      } });
    const inputDeck = generated.staticPath;
    const staticQA = await inspectDeck(run, inputDeck, 'static', draft.pages.length);
    const readability = await auditVisuals(staticQA.directory,staticQA.files,spec.spec,scenes);
    const edit = await verifyEdit(run, inputDeck);
    const warnings = [...draft.warnings, ...run.state.warnings, ...generated.report.warnings,...readability.warnings];
    let staticCaptions,staticRehearsal;
    if(options.staticOnly) {
      const talk=await planTalk(inputDeck,scenes,undefined,{optional:true});
      if(talk.timeline){
        staticCaptions=await saveCaptions(run.dir,talk.timeline);
        staticRehearsal=await rehearsal(run.dir,talk.timeline,staticQA,{warnings:talk.warnings,marks:talk.marks,readability,composition:spec.composition});
      }
      warnings.push(...talk.warnings);
    }
    if (generated.tables?.restored.length) warnings.push({message:'GenOffice 漏写了原生表格，已依据已核对的页面规格补齐并逐格复查。涉及页码为 '+generated.tables.restored.join('、')});
    if (staticQA.issues.length) warnings.push({ message: '静态稿版面提醒见 ' + staticQA.directory + '/audit.json' });
    if (!edit.sameMedia || !edit.pageStructureUnchanged) warnings.push({ message: 'GenOffice 另存时媒体或几何发生变化，详见独立副本编辑核验' });
    const base = {
      input, ...files, activeReview, motionPlan, imageLock, candidateReview, composition:spec.composition, readability, sources, sourceSha256: source.sha256,
      treatment: sample ? 'starlink' : treatment.showcase ? 'showcase' : options.review ? 'reviewed' : 'extractive',
      static: inputDeck, scenes, pages: draft.pages.length, staticGrid: staticQA.grid,
      captions:staticCaptions,rehearsal:staticRehearsal,
      staticChecks: staticQA.directory, tables:generated.tables, cleanup: generated.cleanup, editReadback: edit.readback, warnings
    };
    if(options.staticOnly)base.entry=await writeStartPage(run.dir,base,{
      files:staticQA.files,slides:(await readJSON(generated.planPath)).slides,
      timeline:staticCaptions&&await readJSON(staticCaptions.json)
    });
    await writeJSON(path.join(run.dir, 'static-result.json'), base);
    process.stderr.write('可编辑静态稿 ' + inputDeck + '\n');
    let result = base;
    if (!options.staticOnly) {
      const next = { ...options, scenes };
      const motion = await inRun('motion', { input: inputDeck, scenes, mode: next.mode }, r => finish(r, inputDeck, next, staticQA),
        { output: run.dir, lease: run.lease });
      const unique = new Map([...warnings, ...motion.warnings].map(w => [JSON.stringify(w), w]));
      result = { ...base, ...motion, motionDir: motion.dir, warnings: [...unique.values()] };
      delete result.dir;
      result.entry=await writeStartPage(run.dir,result,{
        files:staticQA.files,slides:(await readJSON(motion.plan)).slides,
        timeline:result.captions&&await readJSON(result.captions.json)
      });
    }
    await writeJSON(path.join(run.dir, 'result.json'), result);
    return result;
  }, { output: options.output });
}
