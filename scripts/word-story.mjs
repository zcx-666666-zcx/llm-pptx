#!/usr/bin/env node
import { parseArgs } from 'node:util';

const help = `用法
  npm run story -- doctor [--output 制作目录] [--json]
  npm run story -- demo [--offline] [--static-only] [--classic] [--mobile] [--vertical]
  npm run story -- extract 文档.docx [--max-pages 12]
  npm run story -- check 文档.docx --review 待校对.json [--strict]
  npm run story -- compare 文档.docx --candidate 第一稿.json --candidate 第二稿.json [--strict]
  npm run story -- make 文档.docx [--online] [--review review.json] [--strict] [--reuse-images image-lock.json] [--static-only | --preview | --mobile] [--vertical]
  npm run story -- rehearse 已微调.pptx --scenes 场景目录 [--captions talk.json | --baseline 上次稿.pptx --carry-captions 旧讲稿.json [--baseline-scenes 旧场景目录]]
  npm run story -- inspect 已微调.pptx --scenes 场景目录 [--baseline 上次稿.pptx] [--output 交付目录]
  npm run story -- refresh 已改数值.pptx --scenes 场景目录 [--output 交付目录]
  npm run story -- animate 已微调.pptx [--scenes 场景目录] [--refresh] [--baseline 上次稿.pptx] [--preview | --mobile] [--vertical] [--captions talk.json | --carry-captions 旧讲稿.json] [--mode loops|native|video]
  npm run story -- showcase 第一份/audience.zip 第二份/audience.zip [--title "离线放映厅"] [--output 交付目录]
  npm run story -- revisions 原稿/audience.zip 改稿/audience.zip [--title "改稿对照"] [--output 交付目录]

demo 使用星链 Word 示例，首次下载已核对的照片与纹理。缓存齐全后可加 --offline。
--classic 在 demo 中保留原版示例。--reuse-images 在 make 中按原文段落复用本机缓存的已选网络配图。
--library 照片目录或图库.json。在 make 中按文件名或标签匹配本地图片，优先于在线搜索。
--art-dir 配图目录。把生成图按页码存放在 extract 或 check 返回的 illustrations.artDir，使用同一文稿和分镜导入。
--theme warm 为通用图文页使用暖色纸张、深棕阴影和光尘，默认 standard。技术示意图沿用原来的配色。
extract 附带场景清单和 review.schema.json。check 离线核对模型返回的 JSON，禁止指定本地文件。
--strict 在 check、compare 或 make --review 中要求段落引用完整、原表和已识别的编号流程完整展示，并核对可识别的行名与量值。
make 默认只使用原文中的图片和本地绘图。--online 允许用主题关键词检索 Wikimedia Commons。
--static-only 保留可编辑稿和场景配方。人工微调后保存到新文件，再用 animate。
inspect 仅检查已保存的文件和配套场景，生成 inspection.html 和 inspection.json。无需启动编辑器。
animate --refresh 先核对手改稿，有数据变化时刷新图表并保留新的可编辑稿，再从保存稿生成动效。
refresh 根据同一张原生表里的新数值重画图表。请检查新副本和讲稿，并把新的 static 和 scenes 一起交给 animate。
rehearse 生成无需联网的排练页，支持修改讲解文案和时间。--captions 仅接受与已保存 PPTX 匹配的讲稿，内容会在观众端公开。
--carry-captions 在 rehearse 或 animate --refresh --preview 中配合 --baseline 使用。核对两版静态稿，保留相同页的讲稿。重拟的页面请在本地排练页检查。
--preview 同时导出 1080p 连续视频和独立的浏览器放映文件，demo 默认开启。
--vertical 包含 --preview，另存 720×1280 竖屏视频。讲稿字幕直接绘入视频。
--mobile 包含 --preview，另存 720p 视频和适合手机的放映文件。
--audience 包含 --mobile，另存观众包 audience.zip。可配合 --vertical，一并提供带字幕的竖版。
showcase 按输入顺序合并 1 至 12 份已核对的观众包，输出可离线搜索和连播的 index.html 及 showcase.zip。需要 ffprobe，含竖版时也使用 FFmpeg。
revisions 比对页序、场景和逐页时长一致的两份观众包，输出同一时刻的双画面对照页和变动记录。需要 FFmpeg 与 ffprobe。
--credits 公开署名.md 只随 --audience 使用。文件全文会进入观众包，须先检查内容和授权。
--generic 对示例也走通用抽取。--output 指定新建运行目录的父目录。
animate 不带场景目录时只为合适的对象增加原生入场动画。
推荐 loops。video 用保存的图文合成整页影片和海报，部分客户端可能只显示海报或停在尾帧。请在静态稿中改动后重新生成。`;

try {
  const { values: v, positionals: args } = parseArgs({ allowPositionals: true, options: {
    help: { type: 'boolean', short: 'h' }, refresh:{type:'boolean'}, baseline:{type:'string'}, preview: { type: 'boolean' }, generic: { type: 'boolean' },
    audience: { type:'boolean' }, credits: {type:'string'}, title: {type:'string'},
    json: { type: 'boolean' }, mobile: { type:'boolean' }, vertical: {type:'boolean'},
    classic: {type:'boolean'}, 'reuse-images': {type:'string'},
    'static-only': { type: 'boolean' }, online: { type: 'boolean' }, offline: { type: 'boolean' },
    review: { type: 'string' }, scenes: { type: 'string' }, mode: { type: 'string' },
    'carry-captions':{type:'string'}, 'baseline-scenes':{type:'string'},
    candidate: { type:'string',multiple:true }, strict:{type:'boolean'},
    library: {type:'string'}, captions: {type:'string'}, 'art-dir':{type:'string'}, theme:{type:'string'},
    output: { type: 'string' }, 'max-pages': { type: 'string' }
  } });
  const [action, file] = args;
  if (v.help || !action) console.log(help);
  else if(action==='inspect'){
    if(args.length!==2||Object.keys(v).some(k=>!['scenes','output','baseline'].includes(k)))throw Error('inspect 只接受已保存稿、--scenes、--baseline 和 --output');
    const {inspectWorkflow}=await import('../src/story/edits.js');
    console.log(JSON.stringify(await inspectWorkflow(file,v),null,2));
  }
  else if(action==='revisions'){
    if(Object.keys(v).some(k=>!['title','output'].includes(k)))throw Error(help);
    const {revisionWorkflow}=await import('../src/story/revisions.js');
    console.log(JSON.stringify(await revisionWorkflow(args.slice(1),v),null,2));
  }
  else if(action==='showcase'){
    if(Object.keys(v).some(k=>!['title','output'].includes(k)))throw Error(help);
    const {showcaseWorkflow}=await import('../src/story/showcase.js');
    console.log(JSON.stringify(await showcaseWorkflow(args.slice(1),v),null,2));
  }
  else if (action==='doctor') {
    if (args.length!==1 || Object.keys(v).some(k=>!['json','output'].includes(k))) throw Error(help);
    if(v.output!==undefined&&!v.output.trim())throw Error('请指定有效的 --output 目录');
    const {diagnose,describe}=await import('../src/doctor.js');
    const report=await diagnose(undefined,{output:v.output});
    console.log(v.json?JSON.stringify(report,null,2):describe(report));
    if (!report.ready.preview || Object.values(report.storage).some(p=>!p.ok)) process.exitCode=1;
  }
  else {
    const allowed = {
      demo: ['offline', 'static-only', 'preview', 'mobile', 'vertical', 'output', 'classic'],
      extract: ['max-pages', 'output'],
      check: ['review', 'output'],
      compare: ['candidate', 'output'],
      make: ['generic', 'online', 'offline', 'review', 'reuse-images', 'library', 'art-dir', 'theme', 'max-pages', 'static-only', 'preview', 'mobile', 'vertical', 'output', 'mode'],
      rehearse: ['scenes','captions','output','baseline','carry-captions','baseline-scenes'],
      refresh: ['scenes','output'],
      animate: ['scenes', 'refresh', 'baseline', 'carry-captions', 'preview', 'mobile', 'vertical', 'mode', 'captions', 'output']
    };
    if (!Object.hasOwn(allowed, action) || args.length !== (action === 'demo' ? 1 : 2)) throw Error(help);
    if(['demo','make','animate'].includes(action))allowed[action].push('audience','credits');
    if(['check','compare','make'].includes(action))allowed[action].push('strict');
    if(action==='make' && v.strict && !v.review)throw Error('make --strict 需同时指定 --review');
    const extra = Object.keys(v).find(k => !allowed[action].includes(k));
    if (extra) throw Error(`${action} 不接受参数 --${extra}\n` + help);
    if (action==='animate' && v.baseline && !v.refresh) throw Error('animate 要比较上次稿件，请同时使用 --refresh 和 --scenes');
    if (v.refresh && !v.scenes) throw Error('animate --refresh 需要 --scenes 指定与手改稿配套的场景目录');
    if (v.offline && v.online) throw Error('不能同时启用在线和离线模式');
    if (v.theme!==undefined && !['standard','warm'].includes(v.theme)) throw Error('theme 仅支持 standard、warm');
    if(v.credits!==undefined && (!v.credits.trim()||!v.audience))throw Error('--credits 仅用于 --audience 观众包，需要有效文件');
    if (v['static-only'] && (v.preview || v.mobile || v.vertical || v.audience || v.mode)) throw Error('静态阶段不接受预览或动画类型参数');
    if (v.mode && !['native', 'loops', 'video'].includes(v.mode)) throw Error('mode 仅支持 native、loops、video');
    if (v.review && v['max-pages']) throw Error('已指定编辑脚本，页数由脚本决定');
    const options = { output: v.output, demo: action === 'demo', mode: v.mode, generic: v.generic, review: v.review, refresh:v.refresh, baseline:v.baseline,
      carryCaptions:v['carry-captions'],baselineScenes:v['baseline-scenes'],staticOnly: v['static-only'],
      audience:v.audience,credits:v.credits,strict:v.strict,
      classic:v.classic, reuseImages:v['reuse-images'], candidates:v.candidate, library:v.library, artDir:v['art-dir'], theme:v.theme,
      mobile:v.mobile, vertical:v.vertical, captions:v.captions, preview: v.preview || v.mobile || v.vertical || (action === 'demo' && !v['static-only']), online: v.online, offline: v.offline,
      maxPages: v['max-pages'] === undefined ? undefined : Number(v['max-pages']), scenes: v.scenes };
    const { exampleWord, extractWorkflow, checkWorkflow, compareWorkflow, makeWorkflow, animateWorkflow, rehearseWorkflow, refreshWorkflow }=await import('../src/story/workflow.js');
    const run = { extract: extractWorkflow, check: checkWorkflow, compare:compareWorkflow, rehearse:rehearseWorkflow, refresh:refreshWorkflow, animate: animateWorkflow }[action] || makeWorkflow;
    const result=await run(action === 'demo' ? exampleWord : file, options);
    console.log(JSON.stringify(result, null, 2));
    if (action==='compare' && !result.validCount) process.exitCode=1;
  }
} catch (error) {
  if(['ENOSPC','EDQUOT'].includes(error.code)||/no space left on device|disk quota exceeded/i.test(error.message))
    console.error('空间或磁盘配额不足。请检查临时目录、项目目录，并用 --output 指向有空间的磁盘。');
  console.error(error.message);
  process.exitCode = 1;
}
