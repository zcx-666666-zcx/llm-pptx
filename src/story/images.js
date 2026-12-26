import path from 'node:path';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { setTimeout as backoff } from 'node:timers/promises';
import { imageSize } from 'image-size';
import { sha256 } from './document.js';
import { photoCandidate, similarImage, candidateSheet } from './quality.js';
import { loadGallery, galleryMatches, readGalleryPicture } from './gallery.js';

const endpoint = 'https://commons.wikimedia.org/w/api.php';
const languageEndpoint = 'https://zh.wikipedia.org/w/api.php';
const articleEndpoint = 'https://en.wikipedia.org/w/api.php';
const hosts = new Set(['upload.wikimedia.org', 'thumb.wikimedia.org', 'assets.science.nasa.gov', 'images-assets.nasa.gov']);
const headers = { 'User-Agent': 'llm-pptx/0.2 (local educational presentation, Wikimedia Commons lookup)' };
const clean = html => (html || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().slice(0, 360);
const reusable = /^(CC0|Public domain|CC BY (?:[1-4]\.0|2\.5))$/i;

async function download(url, maxBytes, fetchImpl) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.port || parsed.username || parsed.password ||
      !(hosts.has(parsed.hostname) || [endpoint, languageEndpoint, articleEndpoint].includes(parsed.origin + parsed.pathname))) {
    throw Error('图片地址不在允许的公开素材站点中');
  }
  const response = await fetchImpl(parsed, { headers, signal: AbortSignal.timeout(25000), redirect: 'error' });
  if (!response.ok) {
    const error = Error(`素材请求失败 HTTP ${response.status}`);
    const wait = response.headers.get('retry-after');
    if ([429, 502, 503, 504].includes(response.status)) {
      error.retry = wait == null ? 800 : Number(wait) * 1000;
    }
    await response.body?.cancel();
    throw error;
  }
  if (+response.headers.get('content-length') > maxBytes) throw Error('素材文件太大');
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxBytes) throw Error('素材下载超过限制');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

// One bounded retry for temporary search congestion. Respect longer server
// wait requests by falling back locally rather than hammering the service.
async function queryMediaWiki(url, size, fetchImpl) {
  for (let attempt = 0; ; attempt++) {
    try {
      const data = JSON.parse(await download(url, size, fetchImpl));
      if (!data.error) return data;
      const error = Error('Wikimedia ' + data.error.code);
      if (['cirrussearch-too-busy-error', 'maxlag', 'readonly'].includes(data.error.code)) error.retry = 950;
      throw error;
    } catch (error) {
      if (attempt || !Number.isFinite(error.retry) || error.retry < 0 || error.retry > 4000) throw error;
      await backoff(error.retry);
    }
  }
}

export function keywords(text) {
  // Do not transmit paragraphs, email, URLs, IDs or author metadata.
  const input = text.replace(/https?:\/\/\S+|\S+@\S+|\S*\d{5,}\S*|\S*[_=]\S*/gu, ' ').trim();
  const noun = input.replace(/^(?:为什么|如何|走进|认识|了解)/u, '').replace(/(?:科普|介绍|概述|工作原理|研究报告|调研报告|的发展|简介|报告|分析)$/u, '');
  if (/^[\p{Script=Han}]{2,9}$/u.test(noun)) return noun;
  const tokens = [...new Intl.Segmenter('zh', { granularity: 'word' }).segment(input)]
    .filter(s => s.isWordLike && s.segment.length > 1 && s.segment.length <= 18)
    .map(s => s.segment).filter(s => !/^(可以|一个|以及|为什么|使用|工作|关于|如何|过程|研究|发展|分析|the|and|for|with|from|\d+)$/iu.test(s));
  return [...new Set(tokens)].slice(0, 3).join(' ');
}

// Resolve a small set of ambiguous technical names locally. Do not transmit
// the sentences that supplied the context. For rhetorical chapter titles,
// prefer the main subject over unrelated matches on single common words.
export function illustrationTopic(page, title) {
  if (page.query) return keywords(page.query);
  const term = keywords(page.title);
  if (page.kind === 'closing' && /[，。？?！!、：:]/u.test(page.title)) return keywords(title);
  const context = [title, page.body].join(' ');
  if (/^(?:海底|海缆|海底电缆|海底电力电缆)$/.test(term) && /发电|电网|升压|电力|输电|送电|电能|风电/.test(context)) return 'Submarine power cable';
  if (/^(?:云|云平台|云服务)$/.test(term) && /计算|服务器|数据库|存储/.test(context)) return 'Data center';
  if (/^(?:芯片|晶片)$/.test(term) && /半导体|晶圆|集成电路|芯片制造/.test(context)) return 'Semiconductor wafer';
  if (/^(?:苹果|Apple)$/i.test(term) && /果园|种植|水果|采摘/.test(context)) return 'Apple orchard';
  return term || keywords(title);
}

// Resolve only short topical keywords. Use exact titles and their redirects,
// never a fuzzy match to an article, paper or person with a similar name.
export async function englishTopics(terms, fetchImpl = fetch) {
  const topics = [...new Set(terms)].filter(t => /^[\p{Script=Han}]{2,9}$/u.test(t));
  const translations = new Map();
  for (let i = 0; i < topics.length; i += 40) {
    const chunk = topics.slice(i, i + 40);
    const params = new URLSearchParams({ action: 'query', format: 'json', titles: chunk.join('|'),
      prop: 'langlinks', redirects: '1', converttitles: '1', lllang: 'en', lllimit: 'max' });
    const { query } = await queryMediaWiki(languageEndpoint + '?' + params, 256 * 1024, fetchImpl);
    if (!query) continue;
    const aliases = new Map(['normalized', 'converted', 'redirects'].flatMap(k => (query[k] || []).map(m => [m.from, m.to])));
    const labels = new Map(Object.values(query.pages || {}).map(p => [p.title, p.langlinks?.[0]?.['*']]));
    for (const term of chunk) {
      let title = term;
      const seen = new Set();
      while (aliases.has(title) && !seen.has(title)) { seen.add(title); title = aliases.get(title); }
      const english = labels.get(title);
      if (english && !/disambiguation/i.test(english) && /^[A-Za-z0-9 '().-]{2,64}$/.test(english)) translations.set(term, english);
    }
  }
  return translations;
}

// If search is overloaded, ask for the photos on the exact article, then
// re-check the title, subject and license on Commons. An article alone
// grants no permission to reuse a photo.
export async function articlePhotos(query, {fetchImpl=fetch}={}) {
  if (!/^[A-Za-z][A-Za-z0-9 '().-]{1,63}$/.test(query) || /\d{5,}/.test(query)) return [];
  const params=new URLSearchParams({action:'query',format:'json',titles:query,redirects:'1',
    prop:'images|pageprops',ppprop:'disambiguation',imlimit:'40'});
  const data=await queryMediaWiki(articleEndpoint+'?'+params,256*1024,fetchImpl);
  const pages=Object.values(data.query?.pages||{});
  if (pages.length!==1 || pages[0].pageprops?.disambiguation !== undefined || 'missing' in pages[0]) return [];
  const titles=(pages[0].images || []).filter(im=>im.ns===6 && /^File:[^|\r\n]{1,159}\.(?:jpe?g|webp|png)$/iu.test(im.title))
    .map(im=>im.title).slice(0,16);
  return titles.length ? searchCommons(query,{fetchImpl,article:titles}) : [];
}

export async function searchCommons(query, { fetchImpl = fetch, title, limit = 10, article } = {}) {
  if (!title && (!query?.trim() || query.length > 90)) return [];
  const params = new URLSearchParams({ action: 'query', format: 'json', prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata', iiurlwidth: '1600', iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl|ImageDescription|Restrictions',
    ...(article ? { titles: article.join('|') } : title ? { titles: 'File:' + title.replace(/^File:/, '') } :
      { generator: 'search', gsrsearch: query + ' filetype:bitmap', gsrnamespace: '6', gsrlimit: String(Math.min(limit, 20)) }) });
  const data = await queryMediaWiki(endpoint + '?' + params, 2 * 1024 * 1024, fetchImpl);
  const terms = (query || '').toLowerCase().split(/\s+/).filter(Boolean);
  return Object.values(data.query?.pages || {}).flatMap(page => {
    const info = page.imageinfo?.[0];
    if (!info || !['image/jpeg', 'image/png', 'image/webp'].includes(info.mime) ||
        info.width < 1100 || info.height < 650) return [];
    const metadata = info.extmetadata, author = clean(metadata?.Artist?.value);
    const license = clean(metadata?.LicenseShortName?.value);
    const description = clean(metadata?.ImageDescription?.value);
    if (!reusable.test(license) || !author || metadata.Restrictions?.value) return [];
    const subject = (page.title + ' ' + description).toLowerCase();
    const hits = terms.filter(term => subject.includes(term)).length;
    if (!title && (hits < Math.ceil(terms.length * 0.65) || /logo|screenshot|\.svg|watermark|infographic|\b(icon|timeline|diagram|graph|chart|map|flag|protest|poster|banner|collage|schematic|potential|speed at \d+)\b/i.test(page.title) ||
        /\b(this map|diagram of|architectural rendering of|computer model of|AI.generated|concept art)\b/i.test(description))) return [];
    const ratio = info.width / info.height;
    const titleHits = terms.filter(term => page.title.toLowerCase().includes(term)).length;
    const phrase = query && page.title.toLowerCase().includes(query.toLowerCase()) ? 2 : 0;
    const score = hits * 3 + titleHits * 0.8 + phrase + Math.min(1, info.width / 2400) - 2 * Math.abs(Math.log(ratio / 1.65))
      - (page.index || 0) / 15 - (info.mime === 'image/png' ? 1.4 : 0);
    const useThumb = info.size > 9 * 1024 * 1024 || info.width > 4200;
    return [{ title: page.title, source: info.descriptionurl, url: useThumb && info.thumburl ? info.thumburl : info.url,
      author, license, terms: metadata.LicenseUrl?.value || '', description, width: info.width, height: info.height, score }];
  }).sort((a, b) => b.score - a.score);
}

export async function acquireImage(asset, cacheDir, { fetchImpl = fetch, offline = false } = {}) {
  const file = path.resolve(cacheDir, sha256(asset.url) + '.bin');
  let buffer, cached = false;
  try {
    buffer = await readFile(file);
    cached = true;
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    if (offline) throw Error('本机尚未缓存这张图 ' + asset.title);
    buffer = await download(asset.url, 15 * 1024 * 1024, fetchImpl);
  }
  const hash = sha256(buffer);
  if (asset.sha256 && asset.sha256 !== hash) throw Error('图片内容已改变，需重新核对 ' + asset.title);
  const { width, height, type } = imageSize(buffer);
  if (!['png', 'jpg', 'webp'].includes(type) || width < 800 || height < 500 || width * height > 40000000) {
    throw Error('图片分辨率或格式不合适');
  }
  if (!cached) {
    await mkdir(cacheDir, { recursive: true, mode: 0o700 });
    await writeFile(file, buffer, { flag: 'wx', mode: 0o600 }).catch(async e => {
      if (e.code !== 'EEXIST' || sha256(await readFile(file)) !== hash) throw e;
    });
  }
  return { ...asset, sha256: hash, file, cached, width, height, type };
}

export async function selectPhotos(draft, source, dir, { online = false, fetchImpl = fetch, cacheDir, overrides = new Map(),library } = {}) {
  const used = new Set(), records = [], warnings = [], seenQueries = new Map();
  const signatures = [], selections = [];
  const local = library ? await loadGallery(library) : [];
  let rateLimited = false;
  const reviewCandidates = async (page,inspected,origin) => {
    if(!inspected.length) return;
    const winner = inspected.filter(it=>it.usable && !it.duplicate).sort((a,b)=>b.score-a.score)[0];
    if(winner) {
      winner.selected=true;
      signatures.push(winner.signature);
    } else warnings.push(`第 ${page.id} 页的候选图片过于相似或细节不足，请在候选图中复核`);
    const sheet=await candidateSheet(dir,page.id,inspected,origin==='library'?'local-':'');
    selections.push({page:page.id,origin,sheet,candidates:inspected.map(({asset,score,quality,usable,selected,duplicate})=>{
      const {title,author,source,url,license,terms,sha256,query,width,height}=asset;
      return {title,author,source,url,license,terms,sha256,query,width,height,score,quality,usable,selected,duplicate};
    })});
    return winner?.asset;
  };
  await mkdir(dir, { recursive: true });
  const byId = new Map(source.pictures.map(p => [p.id, p]));
  const saveEmbedded = async embedded => {
    const file = path.join(dir, embedded.id + '.' + embedded.ext);
    await writeFile(file, embedded.buffer, { flag: 'wx', mode: 0o600 });
    used.add(embedded.id);
    return { file, sha256: embedded.id, source: embedded.source, origin: 'docx',
      license: '原文配图，沿用原文授权范围', width: embedded.width, height: embedded.height };
  };
  const terms = new Map(draft.pages.map(page => [page.id, illustrationTopic(page, draft.title)]));
  // A deliberately drawn demonstration is complete without an unrelated
  // stock photo. Explicit search requests and embedded photos still win.
  const diagram = page => Boolean(page.motion && page.motion.kind !== 'photo');
  const shouldSearch = p => !p.tables.length && (p.query || !p.flow && !diagram(p));
  const fallback = keywords(draft.title);
  let aliases = new Map();
  if (online) {
    const needed = draft.pages.filter(p => !overrides.has(p.id) && !p.pictures.length && shouldSearch(p)
      && !galleryMatches(p,local).length).map(p => terms.get(p.id));
    if (needed.length) {
      try { aliases = await englishTopics([...needed, fallback], fetchImpl); }
      catch { warnings.push('未能取得英文主题名，继续使用原关键词'); }
    }
  }
  for (const page of draft.pages) {
    const [embedded, ...other] = page.tables.length ? [] : [...new Set(page.pictures)].map(id => byId.get(id))
      .filter(p => p && !used.has(p.id) && p.width >= 240 && p.height >= 160);
    const more = [];
    let asset = overrides.get(page.id);
    const reprise = records[0]?.asset;
    if (!asset && !embedded && !page.query && !diagram(page) && !page.tables.length && page.kind === 'closing' &&
        terms.get(page.id) === fallback && reprise?.origin === 'commons') {
      asset = { ...reprise, repriseOf: records[0].page };
    }
    if (!asset && embedded) {
      asset = await saveEmbedded(embedded);
      if (page.kind !== 'cover' && !page.flow) {
        for (const picture of other.slice(0, 2)) more.push(await saveEmbedded(picture));
      }
    }
    if (!asset && local.length && shouldSearch(page)) {
      const inspected=[];
      for(const entry of galleryMatches(page,local).slice(0,8)){
        try{
          const image=await readGalleryPicture(entry);
          if(used.has(image.sha256) || inspected.some(it=>it.asset.sha256===image.sha256))continue;
          const sample=await photoCandidate(image);
          const duplicate=signatures.some(s=>similarImage(s,sample.signature));
          inspected.push({asset:image,...sample,duplicate,selected:false});
          if(inspected.length>=3)break;
        }catch(error){warnings.push(`第 ${page.id} 页图库第 ${entry.index} 张图片读取失败，${error.message}`);}
      }
      asset=await reviewCandidates(page,inspected,'library');
      if(asset&&!asset.reviewed)warnings.push(`第 ${page.id} 页按文件名选择本地图片，发布前请核对作者和使用权`);
    }
    if (!asset && online && shouldSearch(page) && !rateLimited) {
      const primary = terms.get(page.id);
      const queries = [...new Set([aliases.get(primary) || primary, aliases.get(fallback) || fallback])].filter(Boolean);
      const inspected = [], tried = new Set();
      for (const query of queries) {
        try {
          if (!seenQueries.has(query)) {
            seenQueries.set(query, []);
            let found;
            try {
              found=await searchCommons(query, { fetchImpl, limit: 20 });
            } catch (error) {
              if (!error.message.includes('cirrussearch-too-busy-error')) throw error;
              warnings.push(`第 ${page.id} 页图库搜索繁忙，尝试核对同主题百科条目里的公开图片`);
              found=[];
            }
            if (!found.length) found=await articlePhotos(query,{fetchImpl});
            seenQueries.set(query,found);
          }
          const candidates = seenQueries.get(query);
          for (const candidate of candidates.filter(c => !used.has(c.source) && !tried.has(c.source)).slice(0, 4)) {
            tried.add(candidate.source);
            try {
              const image = await acquireImage(candidate, cacheDir || dir, { fetchImpl });
              if (used.has(image.sha256) || inspected.some(it => it.asset.sha256 === image.sha256)) continue;
              const sample = await photoCandidate(image);
              const duplicate = signatures.some(s => similarImage(s, sample.signature));
              inspected.push({asset:{ ...image, query, origin: 'commons', reviewed: false, topicFallback: query !== queries[0] },
                ...sample, duplicate, selected:false});
              if (inspected.length >= 3) break;
            } catch (error) { warnings.push(`第 ${page.id} 页素材下载失败，${error.message}`); }
          }
        } catch (error) {
          warnings.push(`第 ${page.id} 页检索失败，${error.message}`);
          if(error.message.includes('HTTP 429')){
            rateLimited=true;
            warnings.push('图库限流，本次不再请求新图片，后续页面优先使用文档内嵌图片、本地图库和绘图');
            break;
          }
        }
        if (inspected.some(it => it.usable && !it.duplicate) || inspected.length >= 3 || page.query) break;
      }
      asset=await reviewCandidates(page,inspected,'commons');
    }
    if (asset) {
      used.add(asset.sha256);
      used.add(asset.source);
    }
    records.push({ page: page.id, asset: asset || null, more });
  }
  // A photograph can anchor the opening and still appear, uncropped, in
  // its original section. Do not turn charts, tiny icons or forms into covers.
  const landscape = records.flatMap(row => [row.asset, ...row.more].filter(a => a?.origin === 'docx' &&
    /\.(jpe?g|webp)$/i.test(a.file) && a.width >= 1100 && a.height >= 650 &&
    a.width / a.height >= 1.25 && a.width / a.height <= 2.5).map(a => ({ ...a, repriseOf: row.page })));
  for (const [i, page] of draft.pages.entries()) {
    const record = records[i];
    if (record.asset || page.flow || page.tables.length || diagram(page)) continue;
    if (!page.query && landscape.length && ['cover', 'closing'].includes(page.kind)) {
      record.asset = page.kind === 'cover' ? landscape[0] : landscape.at(-1);
    } else {
      warnings.push(`第 ${page.id} 页没有可用照片，采用本地生成的抽象插画`);
    }
  }
  const omitted = source.pictures.filter(p => !used.has(p.id));
  if (omitted.length) warnings.push(`原文中有 ${omitted.length} 张图片未用于配图，详见 document.json。未使用的图片包括 ${omitted.map(p => p.source).join('、')}`);
  return { records, warnings, selections };
}

// Save public choices only. A model or external manifest cannot select a
// filesystem path. Reuse looks up the content in the local cache by URL hash.
export function imageChoices(draft,records) {
  const choices=[];
  for (const [i,p] of draft.pages.entries()) {
    const a=records[i]?.asset;
    if (a?.origin!=='commons') continue;
    const {title,author,license,terms,source,url,sha256,query,topicFallback}=a;
    choices.push({page:p.id,blocks:p.blocks,requested:p.query || '',title,author,license,terms,source,url,
      sha256,query,topicFallback});
  }
  return {version:1,sourceSha256:draft.sourceSha256,choices};
}

export async function reuseImages(draft,lock,cacheDir) {
  if (lock?.version!==1 || !Array.isArray(lock.choices) || lock.choices.length>60 ||
      lock.sourceSha256!==draft.sourceSha256) throw Error('配图记录与当前 Word 文档不一致');
  const overrides=new Map();
  for(const item of lock.choices){
    const {blocks,title,author,license,terms,source,url,sha256,query,topicFallback}=item;
    const matches=draft.pages.filter(p=>JSON.stringify(p.blocks)===JSON.stringify(blocks) &&
      (p.query||'')===(item.requested||'') && !p.tables.length && !p.art && !p.imageId);
    const target=matches.length===1?matches[0]:matches.find(p=>p.id===item.page);
    if(!target || overrides.has(target.id)) throw Error('无法按段落唯一匹配原第 '+item.page+' 页配图，请检查分段、配图关键词和手工选图');
    const validURL=(value,domain)=>{
      try {
        const u=new URL(value);
        return u.protocol==='https:' && !u.username && !u.password && !u.port && domain.has(u.hostname);
      } catch { return false; }
    };
    if (!validURL(url,hosts) || !validURL(source,new Set(['commons.wikimedia.org']))) throw Error('配图记录中存在无效的图片地址');
    if (![title,author,license,source,url].every(s=>typeof s==='string' && s.length>0 && s.length<2400) ||
      !reusable.test(license) || !/^[0-9a-f]{64}$/.test(sha256)) throw Error('配图记录缺少署名、许可或图像摘要');
    const asset=await acquireImage({title,author,license,terms,source,url,sha256},cacheDir,{offline:true});
    overrides.set(target.id,{...asset,origin:'commons',query,topicFallback,reviewed:false,replayed:true});
  }
  return overrides;
}
