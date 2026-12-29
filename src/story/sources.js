// The public companion contains neither the original notes nor build paths.
// Input titles, authored captions and image attributions are plain text.
function plain(text) {
  return String(text || '').replace(/\s+/gu, ' ').trim().replace(/([\\`*_{}\[\]<>|!~])/g, '\\$1')
    .replaceAll('\\<', '&lt;').replaceAll('\\>', '&gt;');
}

function web(value) {
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    return url.href.replaceAll('(', '%28').replaceAll(')', '%29');
  } catch { return null; }
}

function cite(item) {
  const url = web(item.source), terms = web(item.terms);
  const title = plain(item.title || (item.origin === 'docx' ? 'Word 内嵌图' : '指定配图'));
  const license = plain(item.license || (item.origin === 'docx' ? '沿用原文授权范围' : ''));
  return [
    url ? `[${title}](${url})` : title, plain(item.author),
    terms && license ? `[${license}](${terms})` : license
  ].filter(Boolean).join(' · ');
}

function pictures(page, assets) {
  if (page.illustrations) return page.illustrations.map(key => assets[key]);
  const main = assets[page.id];
  if (page.variant === 'table' || page.table && !page.variant) return [];
  const layers = [...(page.textureKeys || []), ...(page.backgroundKeys || [])];
  return [main, ...(main?.additional || []), ...layers.map(key => assets[key])].filter(Boolean);
}

function caption(page) {
  if (page.table) return page.table.excerpt ? '表格节选自原文。' : '表格来自原文。';
  if (page.flow) return '节点和动画按照文稿给出的顺序绘制。';
  return '背景与线条为本地绘制的示意图。';
}

export function sourceGuide(draft, assets) {
  const sample = draft.pages.some(p => p.illustrations || p.textureKeys?.length);
  const lines = [`# ${plain(draft.title)} · 图像与事实来源`, '',
    '按可编辑静态初稿的页序编排。段落编号对应提取文稿中的正文、标题、独立图片和表格。微调页序、增补内容或替换图片后请同步更新出处。', '',
    '部分图像经过缩放、裁切、调色和叠加。图片仅供说明，不代表作者或相关机构为演示内容背书。', ''];
  if (sample) lines.push('地球采用 NASA 的日间、夜间和云层纹理进行球面投影。轨道、波束、位置、相对距离和运动速度均为原理示意。', '');
  if (Object.values(assets).some(a => a?.origin === 'commons')) {
    lines.push('图库根据关键词返回候选图片。对外使用前请核对画面、拍摄地点、作者和原始许可。', '');
  }
  const registry = new Map();
  for (const p of draft.pages) {
    lines.push(`## 第 ${p.id} 页 · ${plain(p.title)}`, '', `Word 原文第 ${p.blocks.join('、')} 段。`, '');
    const refs = (p.facts || p.sources || []).map(web).filter(Boolean);
    const note = p.direction || (p.motion?.kind !== 'photo' && p.motion?.reason);
    if (note) lines.push(plain(note), '');
    if (p.weather) lines.push(p.weather.kind==='glass'?'窗上滑落的水滴是本地合成效果。':'画面中的降雨和灯光变化为本地合成效果。', '');
    if (p.vignette==='reading') lines.push('窗边小景为本地绘制的阅读空间示意，未按实景比例绘制。','');
    if (p.caption) lines.push(plain(p.caption), '');
    if (refs.length) lines.push(refs.map((link, i) => `[${new URL(link).hostname.replace(/^www\./, '')} · 资料 ${i + 1}](${link})`).join('　'), '');
    const used = pictures(p, assets).map(item => {
      const key = cite(item);
      if (!registry.has(key)) registry.set(key, { number: registry.size + 1, pages: new Set() });
      const row = registry.get(key);
      row.pages.add(p.id);
      return '图 ' + row.number;
    });
    if (used.length) lines.push([...new Set(used)].join('、') + '。', '');
    else if (!note) lines.push(caption(p), '');
  }
  if (registry.size) {
    lines.push('## 图像署名与许可', '');
    for (const [text, { number, pages }] of registry) {
      lines.push(`- **图 ${number}**　${text.replace(/。+$/u,'')}。用于第 ${[...pages].join('、')} 页。`);
    }
  }
  return lines.join('\n').trimEnd() + '\n';
}
