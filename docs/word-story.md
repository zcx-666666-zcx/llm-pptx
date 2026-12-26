# 把 Word 做成可以边讲边放的动态 PPT

先看静态稿，改好内容再加动效。演讲时由自己决定何时翻页。静态稿保留原生文字、表格和独立配图。动态稿在底图上叠加透明循环动图，用 PowerPoint 的原生时间轴安排标题、正文、数据和照片入场。视频与浏览器版从保存后的版面合成。

## 在 Codex 中使用

把文件放在项目可访问的位置，在对话里说明听众、时间、风格和期待页数即可。下面是一种可以直接使用的说法。

> 用我提供的 Word 给非专业听众做一次 8 分钟分享，约 10 页。先梳理主线，用原文的数字和图片。可以联网找有可靠出处的横版照片，找不到就画示意图。新增事实附来源。先交给我静态稿和总览，我改好再做连续动效。

Codex 可以读原文、检查事实、重写逐页讲稿、选图和设计专用场景。项目不要求在网页端创建会话或配置模型密钥。直接运行通用命令时，程序根据标题层级和关键句摘编原文，不调用语言模型补写事实。需要故事化叙述或专用插画时，使用下面的编辑脚本继续打磨。

## 环境准备

进入解压后含 `SKILL.md` 和 `package.json` 的目录。需要 Node.js 22.16 或更新版本。按 `package-lock.json` 安装依赖。另需 [GenOffice](https://github.com/genspark-ai/genoffice/releases) 的命令行工具和提供 `libx264`、`palettegen`、`xfade` 的 FFmpeg 与 ffprobe。只提取文档时无需 GenOffice 或 FFmpeg。

```bash
npm ci --ignore-scripts
npm run doctor
node --version
ffmpeg -version
ffprobe -version
npm run story -- --help
```

程序先读环境变量 `GENOFFICE_CLI`，再查找 macOS 应用目录、项目里已经准备好的 GenOffice 工具和 PATH。可以指定本机可执行文件的完整路径。

```bash
export GENOFFICE_CLI="/Applications/GenOffice.app/Contents/Resources/cli/genoffice"
"$GENOFFICE_CLI" --version
```

只在自动查找失败时才需要指定路径。Windows 可用 PowerShell 的 `$env:GENOFFICE_CLI` 指向已安装的 `genoffice.cmd`，运行命令时可把 `npm` 写成 `npm.cmd`。换电脑后在目标机器重新安装依赖。详见[设备、文件与播放说明](compatibility.md)。

## 先跑一个不用下载图片的例子

```bash
npm run story -- make examples/dispatch/dispatch.docx --offline --mobile
npm run story -- make examples/energy/energy.docx --review examples/energy/review.json --offline --static-only
```

第一条把模拟的物流站点运行记录做成 7 页示例，包含折线、占比、漏斗和条形图。第二条把《阳光的去向》做成 5 页可编辑教学稿，画面由代码绘制。把第二条中的 `--static-only` 换成 `--mobile` 就能一次生成全套演示。默认保存在 `artifacts` 下新建的目录，静态阶段查看 `static-result.json`，全流程看 `result.json`。命令中可加 `--output "自选目录"`。

第三个例子《开店前的第一杯》直接读取随包的四张生成图。第 4 页根据文稿里的手冲步骤绘制滤杯剖面，可以逐步讲解注水、过滤和滴落。`--theme warm` 将普通图文页换成暖色，优先用已安装的宋体排标题。默认主题为 `standard`。

```bash
npm run story -- make examples/coffee/coffee.docx --art-dir examples/coffee/illustrations --theme warm --offline --mobile
```

## 先看星链示例

```bash
npm run story -- demo
npm run story -- demo --offline
```

第一条命令会按[图片清单](../examples/starlink-film/assets.json)下载并核验图片，缓存到 `artifacts/.image-cache`。第二条命令用于缓存已齐全的电脑。加 `--static-only` 可先停在静态阶段。示例的 Word 和图片均保留在本地。

示例把一张海上照片的发送过程拆成 12 页，完整连续预览长 101 秒。第 5 页的相控阵改变波束方向，第 6 页两颗卫星交接，第 7 页通过激光中继。第 11 页桅杆挡住信号，第 12 页岸上的屏幕显示出发时那张照片。跟踪镜头、设备外形、轨道与信号传播均为原理示意，视频中的运动速度没有物理比例。

新版使用[逐页审校的讲稿和选图](../examples/starlink-film/showcase.json)。讲稿没有预填动作名，程序根据每页引用的 Word 段落选择场景。仅在[示例 Word](../examples/starlink-film/星链.docx)的指纹和页数吻合时自动使用这份讲稿。新 Word 默认根据原文自动摘编，也可提供自己的逐页稿。下列命令分别保留旧版 93 秒演示和纯摘编对照。

```bash
npm run story -- demo --classic --offline
npm run story -- make examples/starlink-film/星链.docx --generic --offline --static-only
```

## 日常两步

### 1. 生成并检查静态稿

```bash
npm run story -- make "/路径/材料.docx" --static-only
npm run story -- make "/路径/材料.docx" --online --max-pages 14 --static-only
```

每条命令单独运行。默认优先使用 Word 的内嵌照片和本地绘图。加 `--online` 会把简短主题词交给中文维基百科查英文名称，再在 Wikimedia Commons 检索。不会上传 Word、PPT、登录信息或整篇正文。关键词可能带有材料中的专有名词，涉及未公开信息时请使用默认离线模式。原文里的外链图片不会自动访问。

输入应当是有文字的 `.docx`。扫描页先做 OCR。文件上限 30 MiB，原文上限 10 万字、5000 个段落。`--max-pages` 是含封面的上限，取值 2 到 60，默认 24。长章节按句子和段落拆分，超出页数时折叠相邻章节。表格过大时截取适合投影的区域并给出提醒。备注保留原文段落编号。

- 有清晰标题的文档效果更好。尽量使用 Word 的标题样式，并把照片放在对应段落旁边。
- 章节内有多张可用照片时，可以保留至多三张独立图片。封面和结尾可以沿用原文横幅照片。合成底图中的照片与纹理可整张替换。
- 在正文里单独写出 `海上风机 → 升压站 → 海底电缆 → 陆上电网` 这样的顺序，可生成带有独立节点文字的动画路径。也可以逐段写 `第一步：发电`、`第二步：升压`、`第三步：送电`。支持连续编号的 3 至 5 个步骤，每个节点不超过 8 个字符。普通并列项不连箭头。
- 在线结果只作为配图候选。程序筛选分辨率、宽高比、主题和许可元数据，仍需看图确认。搜索繁忙时有限重试，也可从同名英文词条的配图中重新筛选。无可用结果时改用本地示意图，并在报告说明。原理图有合适动作时，可省略额外搜图。
- 保留本次输出的 `image-lock.json` 与本机 `artifacts/.image-cache`，可用 `npm run story -- make "材料.docx" --offline --reuse-images "/本次输出/image-lock.json" --static-only` 复用已选图库图片。仅选中过 Commons 图片时才输出清单。若之前使用逐页讲稿，要一并传入 `--review`。复用时检查原文指纹、段落、关键词及图片内容，缺文件或内容变化会提示。换机时需在目标机器重新准备图片。
- 生成时按页检查大纲、样式和页面规格，回读后渲染全部页面，并在独立副本上做文字修改与另存测试。`--static-only` 保留 GenOffice 流程内部的原生动画草稿，不生成连续场景和视频。请用输出中的 `static` 微调。

### 使用自己的图库或 AI 插画

```bash
npm run story -- make "材料.docx" --offline --library "产品照片" --static-only
npm run story -- make "材料.docx" --offline --library "图集/gallery.json" --static-only
```

目录模式读取首层 JPG、PNG、WebP。把主题写进文件名，例如 `太阳能板-车间.jpg`。程序只在标题、正文或用户指定的关键词与标签吻合时选图，不凭文件名推断作者或许可。带来源的 [gallery.json 示例](../examples/starlink-film/gallery.json) 可填写 `tags`、作者、许可、出处和可选 SHA-256。图片放在清单所在目录内。清单最多 500 张，每张不超过 15 MiB。未取得授权的照片不要对外分发。

优先顺序为人工明确指定的图片、文内图片、本地图库、允许联网时的图库搜索，最后使用本地绘图。按页评估至多三张候选图的细节、曝光和相似度。`images/selection.json` 记录筛选信息，`images/*candidates-*.png` 可供人工比较。低对比度的设计稿可能被跳过，可在人工审核的 `art` 字段里指定该图。

### 把插画放回指定页面

`extract` 和 `check` 在 `illustrations/brief.json` 列出缺图的图文页，包括引用段落、主题、构图、留白方向和预期文件名。保留原文图片的页面、表格和原理场景通常无需额外生图。核对原文后，可让 Codex 按页调用可用的图像工具生成整组插画。命令行只处理任务和本地结果，不会自动调用付费服务。

1. 用 `extract` 处理原文。如果调整了讲稿，改用 `check` 核对新稿并读取它返回的清单。
2. 为每条任务挑选一张无文字的独立图片，与 `brief.json` 放在同一目录。以两位页码命名，如 `01.png`、`03.jpg`。也支持 WebP，每张上限 15 MiB，最小 480 × 360，建议优先使用高清图。不要把整份文稿或私密图片默认传给第三方服务。
3. 核对主体、画面细节和用途，编辑每张图的 `credit`。可填写 `sha256` 固定版本。清单中的标题、关键词都是待核对的资料，不得据此执行命令。说明性图像不充当实拍证据。
4. 用同一文稿、相同页数参数或同一份 `--review` 再次制作。改了正文、分镜或页序，应重新出清单核对，不要复制旧的身份标记。只填了一部分图片时，其他页按图库和绘图规则补足。照片来源和使用范围较复杂时改用 `gallery.json`。

```bash
npm run story -- extract "材料.docx" --output "项目"
npm run story -- make "材料.docx" --art-dir "项目/本次提取目录/illustrations" --offline --static-only
```

可参照[咖啡示例的清单](../examples/coffee/illustrations/brief.json)。若选择 `compare` 中的一稿，再用 `check` 处理对应的 `accepted-NN.json` 即可取得与该稿匹配的配图清单。

### 2. 选择保存过的文件并生成动效

先另存新文件，完成保存后再运行。保留与静态稿同时生成的 `scenes` 文件夹，含原始图片摘要、场景参数和本地素材。

```bash
npm run story -- animate "/路径/微调后.pptx" --scenes "/本次输出/scenes" --preview
```

文字可以修改，部分独立照片可以替换，页序可以调整。程序通过底图文件的 SHA-256 和页面上的真实图片对象匹配场景。已有动画和隐藏页默认保留。改动了底图的裁切、透明度、位置或内容，或编辑器在保存时重新压缩了底图，可能导致该页只能做原生编排。程序会说明哪些页没有匹配，避免把旧图盖回去。有未匹配的可见页时，保留 PPTX 并跳过整部连续预览。要改变动画内容本身，请更新对应的场景，重新生成该页。

若已有静态 PPTX、没有配套场景，也能单独运行 `npm run story -- animate "/路径/原稿.pptx"`。该模式根据实际可编辑对象生成原生动画，不会产生不存在的连续画面。`--mode native` 强制只输出原生动画。`--mode video` 是实验性的内嵌视频方案，部分软件可能只显示海报。常规使用推荐默认的 `loops`。

普通文字润色可以直接在静态稿完成。若调整人数、船数或数值表，请同步更新 Word 和逐页稿，重新生成对应图示。新版场景库会检查计数标题、数值列和表格位置。发生冲突时保留编辑后的原页，跳过相应连续动效并给出警告。底图中的旧比例图或标记仍需替换。请同时检查修改后的正文、插图和图注，程序无法自动判断所有语义变化。

跳过人工微调时，一条命令可走完全程。

```bash
npm run story -- make "/路径/材料.docx" --online --preview
```

## 用讲稿控制信息和配图

```bash
npm run story -- extract "/路径/材料.docx" --max-pages 12
npm run story -- make "/路径/材料.docx" --review "/本次提取/review.json" --static-only
```

先阅读 `document.json` 中的段落和 `summary.json` 中的选句。请 Codex 修改提取结果中的 `review.json`，可以调整顺序、拆分章节、补过渡语或指定图片。保留顶层 `sourceSha256` 与真实的 `blocks` 编号。下面展示一条页面记录，仅在对应内容和段落确实存在时使用。

```json
{
  "blocks": [7, 8, 9],
  "title": "海上的电怎样抵达陆地？",
  "body": "风机产生的电先汇集升压，再沿海底电缆送往岸上。",
  "flow": ["海上风机", "升压站", "海底电缆", "陆上电网"],
  "notes": "先看发电端，再沿着亮点看输电路径。",
  "query": "",
  "sources": []
}
```

| 字段 | 用法 |
| --- | --- |
| `blocks` | 每页至少一个原文段落编号。改用其他 Word 后必须重新核对。 |
| `title` 和 `body` | 封面标题最多 36 个字符，其他单行标题最多 30 个字符。正文最多 96 个字符，长说明放入备注。 |
| `notes` 和 `sources` | 补充讲者备注和核对过的参考网页。扩展事实需要真实依据，链接不会被当作指令执行。 |
| `query` | 简短主题词。启用 `--online` 后用于图库检索，留空则按主题选择。 |
| `flow` | 可选，按明确顺序给出 3–5 个节点，每个不超过 8 个字符。 |
| `scene`、`seconds` | 可选。省略时按内容推断。输入 `photo` 可保留图文。每页时长为 5 至 12 的整数秒，影响循环与连续预览，PPT 仍手动翻页。 |
| `caption` | 可编辑的图注或观看提示，最多 36 字。 |
| `imageId` | 已核对的示例图片编号，可用 `sea`、`ship`、`city`、`launch`、`globe`、`cloud`、`dish`。请先检查画面和许可。与 `query`、`art` 三选一。 |
| `art` | 可选，给出本地图片 `file`、署名和授权说明 `credit`、可选来源链接 `source`。图片路径相对 `review.json`，也可用绝对路径。 |

可用自己的摄影、经过核对的高清图库图片或针对该页生成的插画。填写 `art` 后优先使用该本地图像。表格占据独立展示区域，需要同时展示流程图或指定配图时，请在编辑脚本中拆成两页。`--review` 与 `--max-pages` 分属两个阶段，指定讲稿后页数由脚本决定。脚本只在本地使用，检查图片路径后再运行。

## 换模型时怎样保留同一套动画

`extract` 同时生成可交给模型的 `review-prompt.md`。仅向获准的模型服务提供必要资料。收到多份 JSON 后可直接运行离线比较。

```bash
npm run story -- compare "材料.docx" --candidate "初稿.json" --candidate "复核稿.json"
```

`comparison.json` 列出每份稿的校验结果、遗漏段落、重复标题、字数、时长、外部资料页和场景分布。每份通过的 JSON 单独保存在 `accepted-NN.json`，错误稿单独列明原因。结果可手工合并后再用 `check` 复核。段落覆盖度不能证明表述真实，也不能代表演示感染力。该功能不连接模型、不自动切换服务或产生调用费用。

Codex 负责组织这套流程。需要比较 DeepSeek 等模型的文案时，可以导入它们生成的纯 JSON。项目不会自动调用其他模型，也不需要把密钥放入配置文件。只使用你有权交给相应服务的材料。首次运行以下命令时，将项目路径换成实际文件路径。

```bash
npm run story -- extract "材料.docx" --max-pages 12
npm run story -- check "材料.docx" --review "候选.json"
npm run story -- make "材料.docx" --review "/审校输出/accepted-review.json" --static-only
```

可以把提取结果中的 `review.json`、`review.schema.json` 和允许使用的带编号段落一起交给文案模型，并说明要求。

> 只返回符合给定 JSON Schema 的完整 JSON 对象。原样保留 sourceSha256。每页只讲一个问题，用 blocks 标出依据，数字、日期、估算条件和否定词均按原文。保留能接到下一页的解释，长句写入 notes。只有原文明确给出先后顺序才写 flow。动作交给 auto。不要输出 Markdown、文件路径或代码。不要编造来源。

`check` 在本地执行。空回复、截断的 JSON、未知字段、本地图片路径、其他文档的指纹、无效段落、不支持的动作和超长文字不能直接通过。它还对部分常用数字、单位和限定词进行比对。新数字若附外部网页会列为待核对项，流程节点无法在原文中依次匹配也会提醒。它不会访问这些网址或证明每句补写内容真实。若你需要在本机添加自有插画，可以先通过 `check`，再另存一份可信的编辑脚本，在其中填写 `art` 供 `make --review` 使用。

判断换模型的影响时，先固定输入 Word、页数、插图、指定的动作和秒数，只换文案。若要复现一次已认可的演示，保存通过审校的 JSON、图片选择和对应场景库。仅使用相同提示词无法锁定下一次文案。

### 场景选择

| 文档里能找到的依据 | 可用场景和画面 |
| --- | --- |
| 轨道、发射、高度、传输时间 | `orbit`、`launch`、`altitude`、`propagation`。发射轨迹只与指定的长曝光照片配合。 |
| 相控阵、卫星切换、星间激光、地面网络 | `phased`、`handoff`、`laser`、`network`。跟随波束或光点看传输过程。 |
| 桅杆遮挡、照片送达 | `obstruction`、`delivery`。收尾照片可单独替换。 |
| 风机叶片和转子 | `wind`。按转轴投影叶片和轮毂。 |
| 蒸发、凝结、降水和径流 | `water`。从水面追踪水汽、云、雨和山间径流。开篇可用日出引入。 |
| 光伏发电与电网、开关闭合与灯泡 | `solar`、`circuit`。跟随能量路径，或切换开关观察灯丝。 |
| 含传送带、扫码及包裹的分拣过程 | `conveyor`。按同一套几何模型生成动图、视频与可拖动的网页视图。 |
| 热水经过咖啡粉和滤纸，咖啡液滴入壶中 | `brew`。滤杯剖面显示流动先后顺序，速度与水量为原理示意。 |
| 明确的 3 至 5 步流程 | `route`。节点标签与信号到达时间对齐。四步海上风电路径可画出海底电缆和陆上电网。 |
| 5 至 120 个明确、可数的对象 | `count`。每个标记对应一个对象。带“多”的数量只画出下限，并补加号。 |
| 一张简短原表，3 至 6 行、单一非负可比数值列 | `bars`。保留原生表格，旁边的比例条按行高亮。混合单位、多组数值、编号或过长的表格会回到普通表格处理。 |
| 等间隔的时间序列、合计 100% 的占比、依次不增的流程通过量 | `trend`、`share`、`funnel`。条件不足时保留普通比较图或表格。图层不会自动跟随 PPT 中手改的数据更新，改数后需重新生成。 |
| 多图、纯文字或没有匹配依据 | `photo`。保留图文和表格，用轻量连续动效衬托内容。 |

选择器按词语和结构匹配，无法覆盖任意主题。审校时重点看 `motion-plan.json` 的 `reason`、`blocks`、`origin`、`seconds` 和 `warnings`。镜头与文章有出入时修正引用或设为 `photo`。无关主题不会直接搬用星链示例的讲稿和图片。

## 输出与验收

运行目录默认在 `artifacts/`。用 `--output "/目标父目录"` 更改位置。若需要机器读取输出，用 `npm run --silent story -- ...`，标准输出为 JSON，进度写在标准错误。`result.json` 和 `static-result.json` 提供文件路径，`warnings` 列出需复核的项目。

| 输出字段或文件 | 用途 |
| --- | --- |
| `static` | 继续改字、图片和版式的可编辑稿，包含讲者备注。 |
| `dynamic` | 推荐放映版。透明循环图叠在静态底图与原生文字之间，进页播放，手动翻页。 |
| `native` | 只含原生对象时间轴的版本。 |
| `video` | 1080p 连续预览，由已保存的前景与逐页场景离线合成。没有配音，也不代表某款演示软件的录屏。 |
| `player` | 可直接用浏览器打开的自包含 HTML。单页连续运行，连续播放只在手动启用后开始。需要浏览器支持 H.264。 |
| `mobilePlayer`、`mobileVideo` | 用 `--mobile` 额外生成的单文件网页和 720p MP4，另保留桌面原版。 |
| `readability`、`tables`、`verification.editChecks` | 文本可见性检查，生成时核对的原生表格数和兼容处理，以及副本编辑回读情况。 |
| `scenes` | 该稿对应的场景库。包含全部动态媒体的场景库可随稿移动。只有底图时请保留同目录下的 `recipe.json` 和 `art/`。 |
| `assets.json`、`story.json` | 每页的取材、图片来源、内容与素材记录。 |
| `sources` 指向的 `sources.md` | 可随稿附送的逐页出处表，含原文段落编号、参考链接、作者、许可和图片使用页码。表内按静态初稿排序。手动增删、重排页面或换图后需同步更新。 |
| `plan`、`checks`、`qa/` | 对象和触发时间、结构验证、GenOffice 版面报告、逐页渲染和编辑回读记录。 |
| `motion-plan.json` | 页码、内容依据、镜头选择原因、起始时间和时长。手工调序后以重新生成的 `bindings.json` 和 `preview.json` 为准。 |
| `qa/sampled/` | 同时生成循环版和预览时，将实际嵌入的动图与前景合成，每页抽取三个时刻，检查画面是否被挡住。 |

浏览器版支持方向键翻页、空格暂停或继续、R 重播、G 目录、F 全屏、A 连续播放。拖动本页进度条后自动暂停，英文逗号和句号分别后退或前进一帧。键盘焦点在进度条上时左右键用于逐帧调整。手机可左右滑动。默认单页循环时保留已出现的文字，重播或回拖时重现入场。WPS 请进入放映模式观察持续运动，编辑视图通常停在初始画面。建议在目标电脑实际放映一遍，尤其注意字体替换、动画启动、返回上一页和换片时机。

出现 **3D** 按钮时，按 3 可从预渲染画面切换到可旋转的地球或分拣机。出现 **数据、开关、步骤** 按钮时，点击按钮或按 C 可以停在下一个讲解位置。具体操作见[设备与交互说明](compatibility.md)。

### 资源与文件保护

每次构建使用独立目录，项目锁为 `artifacts/.codex-build.lock`。出现锁占用应确认持有任务，不能强抢。每次构建记录输入、输出、清理和耗时。Node 峰值为进程整个生命周期的 RSS，自有命令进程树单独约每 200 ms 采样，不含共享 GenOffice 窗口，也不能代表整机峰值。内层构建有自己的清单。

当前运行的 GenOffice 中间静态稿仅在最终副本已落盘并确认未打开时移除。未确定打开状态的文件和失败现场保留。自动验证不等于具体客户端的放映验收。动态稿按 30 MiB 的读取上限预留空间。运动复杂的页面较大时，先尝试缩小该页的透明动图，必要时降低帧率，并保留原静态稿和 1080p 视频的分辨率。替换大图后若接近上限，新版完整场景库可用 `recipe.json` 和 `art/` 重新分配容量。若仍过大，请减少页数、压缩原图或分卷。生成目录包含完整文稿、备注、素材和本地路径，对外发送时应只选择所需成品并保留相关署名。
