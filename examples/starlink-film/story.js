import { layout } from './library.js';
import { words as T, pic, credit } from '../../src/story/layout.js';

const references = {
  launch: 'https://www.space.com/spacex-launches-60-starlink-internet-satellites.html',
  deployment: 'https://www.spacex.com/media/starlink_media_kit_jan2020.pdf',
  hardware: 'https://starlink.com/technology',
  radio: 'https://starlink.com/gb/specifications',
  latency: 'https://starlink.com/public-files/StarlinkLatency.pdf',
  sea: 'https://starlink.com/public-files/Carnival.pdf',
  fleet: 'https://www.carnivalcorp.com/media-center/news-releases/carnival-corporation-rolls-out-spacexs-innovative-starlink-across-entire-global-fleet-rivaling-the-best-wi-fi-experiences-available-on-land/',
  switch: 'https://starlink.com/gm/updates/starlink-beam-switching',
  obstruction: 'https://starlink.com/bw/support/article/d79d6c7f-b871-78fb-8083-a11f41b45eeb'
};
const earth = ['day', 'night', 'clouds'];
const titles = {
  launch: '一枚火箭，60 颗卫星', altitude: '低轨缩短了信号的路程',
  laser: '激光把数据传给下一颗卫星', gateway: '照片在网关回到地面',
  propagation: '信号在太空走了多久？', fleet: '嘉年华船队接入星链'
};
// Codex editorial choices are bound to the actual Word document. Applying
// these words to an arbitrary input deck would silently misrepresent it.
export const sampleHash = '235c955c82267a5554d320fbb7bf1edee62f957fd432d780c56ff72a8286229e';
const treatment = [
  [earth, ['hardware', 'sea'], '沿着一张照片的发送路径，观察船上终端、低轨卫星和地面网络怎样配合。地球右侧的轨道用来引出这一问题。'],
  [['cloud'], ['sea'], '以船尾的海面为照片内容。先辨认手机、船上无线网络和甲板终端三个节点，分清船内通信和卫星上行。'],
  [['stack', 'launch'], ['launch', 'deployment'], '左下角的原文配图为 2019 年任务的卫星堆栈。右侧用 2023 年另一次星链发射的长曝光解释火箭如何起飞。'],
  [earth, ['sea', 'latency'], '用约 550 公里的一条低轨与约 3.6 万公里的静止轨道比较，解释无线电传播距离。不同批次并不都在同一高度。'],
  [['dish'], ['radio', 'hardware'], '左侧为邮轮上的星链天线实拍，右侧用一排天线单元和波前表现相位改变时主波束方向的变化。'],
  [earth, ['switch', 'obstruction'], '同一地面位置先后接入不同卫星，橙色光束指出当前链路。现场可以观察到接力发生在相邻两颗卫星之间。'],
  [earth, ['hardware', 'latency'], '两端蓝色虚线连接地面，轨道上的橙色实线代表可能使用的星间激光路径。直达网关时也可以跳过星间中继。'],
  [['city'], ['latency'], '纽约夜景作为城市网络示意。光点沿地面网络分流，表示照片经地面网关和应用服务器抵达收件人。'],
  [[], ['latency', 'sea'], '将两段各 550 公里的理想化传播距离相加后除以光速。用约 3.7 毫秒说明传播时延和文件传输时间的区别。'],
  [['ship'], ['fleet', 'sea'], '以嘉年华集团的公告和运营商案例为依据。邮轮照片摄于 2014 年，只展示船型，不能证明当年的星链接入。'],
  [['sea'], ['obstruction', 'latency'], '叠加的桅杆与卫星为示意。观察射线碰到障碍物时的变化，再区分遮挡与多人同时使用造成的带宽竞争。'],
  [['globe', 'cloud'], ['latency', 'sea'], '用地球夜景中的一段弧线回顾照片由船到岸的传输。两端位置和时间经过简化，实际传输路径会改变。']
];

export function storyDraft(draft) {
  if (draft.sourceSha256 !== sampleHash || draft.pages.length !== treatment.length) throw Error('示例脚本与 Word 不匹配，请对新文档运行通用生成流程');
  return { ...draft, pages: draft.pages.map((page, i) => ({
    ...page, ...layout[i], sourceHeading: page.title, title: titles[layout[i].scene] || page.title,
    illustrations: treatment[i][0], facts: treatment[i][1].map(key => references[key]), direction: treatment[i][2]
  })) };
}

export function outlineFor(page) {
  const layouts = {
    front: 'cover_full_image_overlay', offshore: 'full_image_text_overlay', launch: 'left_text_right_image',
    altitude: 'hero_big_number', phased: 'two_column_comparison', handoff: 'left_text_right_image',
    laser: 'two_column_comparison', gateway: 'full_image_text_overlay', propagation: 'hero_big_number',
    fleet: 'left_text_right_image', blocked: 'full_image_text_overlay', arrival: 'closing_cta'
  };
  const photos = {
    cloud: 'Caribbean wake cloudscape from ship', stack: 'Starlink satellites stacked 2019 SpaceX',
    launch: 'Starlink 6-3 launch long exposure 2023', dish: 'Starlink dish cruise ship',
    city: 'ISS New York City night lights', ship: 'Carnival Dream 2014 Coast Guard',
    sea: 'ocean view towards pale yellow horizon', globe: 'ISS Italy night view'
  };
  return { title: page.title, type: page.kind, layout: layouts[page.scene],
    brief: page.direction, image_queries: page.illustrations.map(id => photos[id]).filter(Boolean) };
}

export function authorPage(page, assets) {
  const notes = [page.notes, 'Word 原文段落 ' + page.blocks.join('、'),
    ...page.facts, '图像与动效', '画面采用原始照片或地图的裁切与叠加。轨道、光束和运动速度均为原理示意，未按比例绘制。',
    ...page.illustrations.map(id => credit(assets[id]))].join('\n');
  const title = page.title;
  const ill = id => assets[id].file;
  const main = (x, y, w, text) => T(x, y, w, 157, text, 'body', 'muted', { lineSpacingPct: 120 });
  const label = (x, y, w, text, color = 'text') => T(x, y, w, 40, text, 'label', color, { align: 'center' });
  const number = (value, unit, color, y, size = 'number') => {
    const box = T(68, y, 491, 172, value, size, color);
    box.paragraphs[0].runs.push({ text: ' ' + unit, style: 'unit', color });
    return box;
  };
  const stage = {
    front: () => [
      T(82, 192, 405, 42, 'STARLINK', 'name', 'accent1', { spacingPt: 6 }),
      T(70, 236, 446, 205, title, 'cover', 'white', { spacingPt: 4 }),
      T(83, 462, 521, 68, page.body, 'subtitle')
    ],
    offshore: () => [
      T(72, 403, 590, 92, title, 'heading'),
      main(74, 508, 577, '手机连上船舱里的 Wi-Fi。按下发送，照片就\n沿着船内网络传到甲板上的星链终端。'),
      label(661, 537, 130, '手机'), label(849, 537, 184, '船上 Wi-Fi'), label(1073, 537, 164, '甲板终端')
    ],
    launch: () => [
      T(73, 76, 630, 85, title, 'title'),
      main(76, 184, 530, '2019 年 5 月，马斯克创办的 SpaceX\n用猎鹰 9 号送出首批 60 颗星链卫星。\n此后，多次发射逐步建起了这张网络。'),
      pic(ill('stack'), 76, 382, 352, 198),
      T(76, 594, 492, 45, '2019 年的卫星堆栈', 'caption'),
      T(796, 660, 416, 40, '右图为 2023 年星链任务发射长曝光', 'caption', 'muted', { align: 'right' })
    ],
    altitude: () => [
      T(72, 79, 666, 75, title, 'heading'),
      number('550', '公里', 'accent1', 167),
      main(76, 354, 536, '这是一条典型星链轨道的近似高度。\n地球静止卫星离地约 3.6 万公里，\n信号往返要走更远的路。')
    ],
    phased: () => [
      pic(ill('dish'), 0, 0, 563, 501, { focus: [0.56, 0.5] }),
      T(63, 550, 464, 57, '邮轮甲板上的星链天线', 'subtitle', 'ink', { bold: true }),
      T(64, 614, 469, 46, '两块平板各自朝向开阔的天空。', 'under', 'slate'),
      T(627, 77, 610, 83, title, 'heading', 'ink'),
      T(628, 180, 576, 127, '平板上的许多天线单元一起发射信号。\n调节各单元的相位，波束就能转向，\n面板无需跟着卫星来回转动。', 'body', 'slate', { lineSpacingPct: 115 }),
      T(627, 636, 590, 45, '相控阵波束转向示意', 'under', 'slate', { align: 'center' })
    ],
    handoff: () => [
      T(72, 169, 552, 86, title, 'title'),
      T(75, 273, 508, 67, '下一颗卫星接手传输', 'subtitle', 'accent1', { bold: true }),
      main(75, 363, 520, '终端会在可见的卫星之间切换。\n当原来的链路快要失效时，网络可以\n把后续数据交给另一颗卫星。'),
      label(764, 567, 238, '同一艘船上的终端')
    ],
    laser: () => [
      T(712, 144, 536, 82, title, 'compact'),
      main(715, 253, 517, '远洋上空的卫星有时够不到地面网关。\n它可以先用激光把数据转给邻近卫星，\n再由有条件下行的卫星送回地面。'),
      T(716, 458, 478, 49, '橙色实线代表星间激光链路', 'label', 'accent1'),
      T(716, 514, 478, 49, '蓝色虚线代表星地无线电链路', 'label', 'accent2')
    ],
    gateway: () => [
      T(70, 217, 534, 96, title, 'title'),
      main(74, 346, 532, '网关接收卫星传回的信号，把数据\n送入地面网络。应用服务器收到照片后，\n再把它发到收件人的设备上。'),
      T(74, 639, 566, 43, '纽约夜景上的连线仅示意数据流向', 'caption')
    ],
    propagation: () => [
      T(72, 80, 580, 78, title, 'heading', 'ink'),
      number('3.7', '毫秒', 'rust', 175),
      T(75, 361, 498, 130, '假设上行、下行各走 550 公里，\n信号从船到卫星再到网关，\n仅传播就需要约 3.7 毫秒。', 'body', 'slate', { lineSpacingPct: 116 }),
      T(75, 567, 502, 90, '传完一张照片还要考虑文件大小、\n上传速率和网络排队时间。', 'under', 'slate'),
      label(796, 71, 236, '低轨卫星', 'ink'),
      label(561, 285, 176, '上行', 'ink'), label(1090, 285, 172, '下行', 'ink'),
      label(582, 414, 137, '终端', 'ink'), label(1097, 414, 154, '网关', 'ink'),
      T(593, 624, 638, 50, '1,100 公里 ÷ 30 万公里/秒 ≈ 0.0037 秒', 'formula', 'rust', { align: 'center' })
    ],
    fleet: () => [
      pic(ill('ship'), 610, 0, 670, 720, { focus: [0.38, 0.5] }),
      T(74, 75, 517, 74, title, 'heading', 'ink'),
      number('90+', '艘邮轮', 'ink', 154, 'big'),
      T(75, 337, 487, 135, '2024 年 5 月，嘉年华集团宣布\n全球船队已部署星链。多台终端分担\n乘客通信和船上设备回传的流量。', 'body', 'slate', { lineSpacingPct: 112 }),
      T(75, 620, 511, 68, '船队规模来自星链案例。右图为 2014 年拍摄的\nCarnival Dream 号，展示船型。', 'caption', 'slate')
    ],
    blocked: () => [
      T(71, 136, 570, 86, title, 'heading'),
      T(74, 261, 492, 50, '桅杆挡住了天空', 'subtitle', 'accent1', { bold: true }),
      T(75, 322, 511, 88, '卫星经过桅杆后方时，终端可能会\n短暂失去这条链路。', 'body'),
      T(74, 451, 498, 50, '上传的人太多', 'subtitle', 'accent1', { bold: true }),
      T(75, 513, 515, 94, '即使天空开阔，乘客同时上传照片，\n每个人能分到的带宽也可能变少。', 'body')
    ],
    arrival: () => [
      T(73, 206, 610, 91, title, 'title'),
      main(76, 337, 563, '船在走，卫星也在移动。船上的终端、\n低轨卫星和地面网关一路接力，\n把这片海送到了另一块屏幕上。'),
      pic(ill('cloud'), 916, 55, 271, 286, { focus: [0.5, 0.12] })
    ]
  };
  return { notes, elements: stage[page.scene]() };
}

// Absolute times are offsets from slide entry. Roles come from the current
// document, so changes to text or shape IDs do not require a stale plan.
export function timing(scene, obj, index) {
  const cue = (time, effect = 'rise', duration = 690) => [time, effect, duration];
  const t = obj.text.replace(/\s/g, '');
  if (!scene) return;
  if (obj.type === 'pic') {
    if (scene === 'arrival') return cue(1170, 'fade', 1200);
    if (scene === 'launch') return cue(730, 'wipe', 950);
    return cue(30, 'fade', 830);
  }
  if (scene === 'front') return [cue(150, 'wipe', 1010), cue(410, 'rise', 1100), cue(1130, 'fade', 900)][index];
  if (scene === 'offshore' && ['手机', '船上Wi-Fi', '甲板终端'].includes(t)) {
    return cue({ 手机: 650, '船上Wi-Fi': 1170, 甲板终端: 1650 }[t], 'fade', 470);
  }
  if (scene === 'propagation') {
    if (/^3\.7/.test(t)) return cue(1630, 'rise', 850);
    if (t.includes('÷')) return cue(1110, 'wipe', 1050);
    if (/^(网关|下行)/.test(t)) return cue(880, 'fade', 480);
    if (/^(终端|上行|低轨卫星)/.test(t)) return cue(390, 'fade', 480);
    if (t.startsWith('传完')) return cue(2240, 'fade');
  }
  if (scene === 'phased') return [null, cue(550), cue(760, 'fade'), cue(90), cue(480), cue(1210, 'fade')][index];
  if (scene === 'blocked') return [cue(90), cue(530, 'wipe'), cue(760), cue(1910, 'wipe'), cue(2180)][index];
  if (scene === 'fleet' || scene === 'altitude') {
    if (/^\d+/.test(t) && t.length < 14) return cue(560, 'rise', 850);
    return cue(index < 2 ? 140 : 1040 + (index - 2) * 220, index < 2 ? 'rise' : 'fade', 750);
  }
  if (scene === 'laser' && /^(蓝色|橙色)/.test(t)) return cue(t.startsWith('蓝色') ? 1470 : 940, 'wipe', 700);
  return cue(100 + Math.min(index, 6) * 360, index ? 'fade' : 'rise', 760);
}
