# llm-pptx · 从 Word 到动态演示

[English](README.en.md)　·　[下载 Codex 技能](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.8.0/llm-pptx-0.8.0-skill.zip)　·　[看一分钟横屏样片](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.5.0/llm-pptx-0.5.0-preview.mp4)　·　[看竖屏样片](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.5.0/llm-pptx-0.5.0-portrait.mp4)　·　[操作手册](docs/word-story.md)　·　[设备与实测](docs/compatibility.md)

给一份 Word，先得到可以自己改字、换图的 PowerPoint。定稿后，让动画解释画面里的变化。讲齿轮时，观察小轮转一圈，大轮转了多少。讲星链时，跟着一张海上拍的照片，看信号如何从一颗卫星交给下一颗。

![从雨夜候车厅到阅读室、借阅四步和按实际分钟推进的日程，节选自导出影片](docs/demo/night.gif)

## 卫星怎样接力？

![第 6 页的九秒影片。波束从右侧卫星转到左侧卫星，地面的接收端保持在原位](docs/demo/handoff.gif)

[看九秒原片](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.8.0/llm-pptx-0.8.0-handoff.mp4) · [下载星链放映包](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.8.0/llm-pptx-0.8.0-starlink.zip) · [下载星链排练包](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.8.0/llm-pptx-0.8.0-speaker.zip) · [图像署名和资料出处](docs/demo/starlink-credits.md)

**直接放映**　解压放映包，用浏览器打开 `星链放映/index.html`，或用演示软件打开 `story.pptx`。停在第 6 页，看看两束光在何时交接。全片 12 页，1 分 41 秒，含竖屏字幕版。

**接着排练**　这次只改了第 6 页标题，其余 11 页的 34 句讲稿连同出场时间都可以保留。打开排练包中的 `星链排练/rehearsal.html`，点「核对第 6 页」和「4.050 s」。切换「现稿字幕」和「上次字幕」，画面停在同一时刻。想保留原来的节奏，点「沿用上次这组句子」，再保存讲稿。[用自己的稿件试一次](docs/word-story.md#改稿后保留已经排好的讲稿)

<details>
<summary>查看两版讲稿怎样配合画面</summary>

![停在卫星接力的画面上，可以按秒定位现稿和上次的句子](docs/demo/speaker.jpg)

</details>

## 先看动态效果

[下载离线放映室](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.6.0/llm-pptx-0.6.0-studio.zip)，完整解压后用浏览器打开 `放映室/index.html`。先看星链第 6 页移交信号，点「借阅四步」看连续动作，点「改稿对照」核对两个版本。包里有两份 Word、可编辑的静态 PPTX、逐页影片版 PPTX、轻量互动网页和 720p 成片。

![放映室展示星链信号交接和四个片段入口](docs/demo/screening.jpg)

## 用演示软件直接播放

下载 [星链 · 12 页，含图片署名](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.6.0/llm-pptx-0.6.0-starlink-video.zip) 或 [夜读 · 7 页](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.6.0/llm-pptx-0.6.0-night-video.pptx)。解压星链后打开 PPTX，从第一页开始放映。进入每页时播放一段带文字、图表的短片，用方向键手动换页。星链第 6 页展示卫星如何接力，夜读第 5 页展示怎样留出十分钟换场。目标电脑需支持内嵌 H.264，现场请先试放。

## 改了五分钟，动画跟上了吗？

**[下载单文件改稿对照页](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.6.0/llm-pptx-0.6.0-revisions.html)**，用浏览器打开。夜读的共读开始时间从 18:30 推迟到 18:35。打开时，左右两版都停在 18:32。左边已进入共读，右边还在选书。按空格继续，按 X 找出画面差异，按 D 回到并排。

![改稿对照页同时显示 18:32 的原稿和改稿，底部列出三页的四处修改](docs/demo/revisions.jpg)

## 先试一份成品

**[下载六套离线演示合集 · 约 84 MiB](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.5.0/llm-pptx-0.5.0-showcase.zip)**。全部解压后打开 `index.html`，点「从头连播」可在 5 分 51 秒内看完 42 页。搜「邻里共读」可以跳到换场时刻，点「互动」可从这一页进入演示。

**《末班车后的书房》** 把一份带三张表和四个编号段落的 Word 做成 7 页演示。夜读室与数据均为虚构。第 3 页看座位增减，第 5 页观察时钟经过 19:10 到 19:20 的空档。

[下载可直接修改的夜读示例](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.5.0/llm-pptx-0.5.0-night.zip)　·　[只看互动版](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.5.0/llm-pptx-0.5.0-night-audience.zip)　·　[查看原文](examples/night/night.md)

**打开完整示例**，把夜读压缩包完整解压后，双击 `夜读/index.html`。点选第 5 页，再点「互动放映」或「排练与字幕」，直接从当页开始。点选「在文件夹中查找」可以看到每份原件的位置。

**只想观看**，下载观众包，解压后在浏览器打开 `player-mobile.html`。想连续看完，按 A。手机上可以直接播放带字幕的 `preview-vertical.mp4`。观看无需安装创作工具。

**想练讲**，下载[六套独立排练页](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.5.0/llm-pptx-0.5.0-rehearsals.zip)。在任一主题的 `rehearsal.html` 点「静动对照」，播放或拖动进度条，左右移动分隔线。左边是保存的 PPTX，右边是影片的当前帧。

**想改稿**，下载完整示例。打开 `static.pptx` 做修改，先另存一份。`rehearsal.html` 可以对着影片改字幕，`story.pptx` 用于现场放映。另附 Word、原生动画版、两种清晰度的离线网页和视频、匹配的场景及图像出处。

| 示例 | 解压后试一试 | 观众包 | 完整示例 |
| --- | --- | --- | --- |
| 末班车后的书房 · 7 页 · 60 秒 | 第 3 页点表格比较前后两列，第 4 页按 C 逐步借书，第 5 页定位各场活动 | [观看](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.5.0/llm-pptx-0.5.0-night-audience.zip) | [下载](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.5.0/llm-pptx-0.5.0-night.zip) |
| 海上的照片如何传回岸上 · 12 页 · 101 秒 | 星链第 6 页按 C 观察波束交接，第 9 页点“试算”改变路径长度 | [观看](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-starlink-audience.zip) | [下载](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-starlink.zip) |
| 转一圈，能做什么？ · 6 页 · 52 秒 | 第 2 页按 3，拖动小齿轮。第 5 页让连杆推拉滑块，观察两端换向 | [观看](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-mechanics-audience.zip) | [下载](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-mechanics.zip) |
| 一只包裹的夜班 · 7 页 · 57 秒 | 旋转分拣机。第 3 至 6 页点“对比”，从原表选两行算差值 | [观看](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-dispatch-audience.zip) | [下载](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-dispatch.zip) |
| 开店前的第一杯 · 5 页 · 37 秒 | 看第 4 页的剖面，追踪水穿过咖啡粉再滴入壶里的过程 | [观看](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.4.0/llm-pptx-0.4.0-coffee-audience.zip) | [下载](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.4.0/llm-pptx-0.4.0-coffee.zip) |
| 阳光的去向 · 5 页 · 44 秒 | 第 2 页按 C 逐步看水循环。第 5 页观察灯泡何时亮起 | [观看](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.4.0/llm-pptx-0.4.0-energy-audience.zip) | [下载](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.4.0/llm-pptx-0.4.0-energy.zip) |

![竖屏影片截图，分别展示轨道高度、齿轮转角和表格高亮](docs/demo/mobile.jpg)

[星链竖屏视频](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-starlink-vertical.mp4) · [图片与事实来源](docs/demo/starlink-credits.md) · 其他可离线制作的题材有 [水循环和电路](examples/energy/energy.md)、[咖啡店的清晨](examples/coffee/coffee.md)。物流数据为模拟值。星链的距离、速度和机械构造按原理示意。视频由程序合成，无音轨。

星链、机械和物流沿用 0.3.1 的完整示例与观众包。咖啡与自然科学使用 0.4.0 的竖屏取景。五份旧观众包均可与新版夜读示例组合。

![机械传动示例，依次演示外啮合齿轮、开口带传动、齿轮齿条和曲柄滑块，取自导出影片](docs/demo/mechanics.gif)

## 从一份已经改过的 PPTX 接着做

[下载改稿练习包](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.7.0/llm-pptx-0.7.0-edit-kit.zip)，解压后打开 `夜读改稿/index.html`。可以直接看[制片前的检查单](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.7.0/llm-pptx-0.7.0-inspection.html)或[两版同步播放](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.7.0/llm-pptx-0.7.0-changes.html)。这个例子换了封面标题，还调整了座位、日程和模拟客流。第 5 页的两个时间一起改成 18:35，动画的交接点也跟着移动。

想亲手试一次，把解压后的 `夜读改稿` 放到装好依赖的项目目录中。先运行第一条，打开返回的 `html` 核对。再运行第二条，生成独立的新静态稿、放映 PPTX 和互动影片。

```bash
npm run story -- inspect "夜读改稿/edited.pptx" --baseline "夜读改稿/before.pptx" --scenes "夜读改稿/scenes" --output "交付"
npm run story -- animate "夜读改稿/edited.pptx" --baseline "夜读改稿/before.pptx" --scenes "夜读改稿/scenes" --refresh --mode video --mobile --output "交付"
```

第一条只读取本地文件，无需启动 Office。第二条需要 GenOffice、FFmpeg 和 ffprobe。`edited.pptx` 是练习用的中间稿，原表已改，背景图仍旧。放映时使用 `story.pptx`。继续修改成品时将 `static.pptx` 另存，再配合 `updated-scenes` 使用。[检查范围与限制](docs/word-story.md#检查手改稿)

<details>
<summary>查看更新前的检查单</summary>

![封面改题、第 3 页座位增加两席、两处时间延后五分钟、第 6 页人数调整](docs/demo/inspection.jpg)

</details>

## 试一次改表和再生成

解压夜读完整示例，把 `static.pptx` 另存为 `修改稿.pptx`。把第 3 页“共读长桌”的改造后座位数从 12 改为 14，保存并关闭。在已安装依赖的项目目录运行下方命令，按实际位置替换路径。

```bash
npm run story -- refresh "夜读/修改稿.pptx" --scenes "夜读/scenes" --output "交付"
```

打开新目录里的 `refreshed.pptx`，检查图形、表格、讲稿与结论，再用**新目录**里的 `scenes` 继续排练和制片。只改文字可直接从原场景生成。详见[改表与跨机交接](docs/word-story.md#改表后重画图形)。

## 用自己的课件制作放映厅

先为各份演示生成 `audience.zip`，核对画面、字幕和署名。按希望播放的顺序指定文件即可。

```bash
npm run story -- showcase "第一讲/audience.zip" "第二讲/audience.zip" --title "原理课" --output "交付"
```

打开新目录里的 `offline/index.html` 查看。给观众发送 `showcase.zip`，完整解压后即可使用。支持 1 至 12 份可信的项目观众包，每份最多 256 MiB，合集文件总量上限 1.9 GB。详见[离线放映厅说明](docs/word-story.md)。

## 制作第一份演示

使用 [Node.js](https://nodejs.org/) 22.16 或更新版本。制作可编辑稿需要 [GenOffice 及其 CLI](https://github.com/genspark-ai/genoffice/releases)。要导出动态媒体，另装含 libx264 的 [FFmpeg 与 ffprobe](https://ffmpeg.org/download.html)。只提取文稿、校对分镜时，安装 Node.js 和项目依赖即可。

**作为 Codex 技能使用**　解压[技能包](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.8.0/llm-pptx-0.8.0-skill.zip)，把其中的 `llm-pptx` 文件夹放在用户主目录的 `.agents/skills/` 下。检查 `~/.agents/skills/llm-pptx/SKILL.md` 存在，Windows 对应 `%USERPROFILE%\.agents\skills\llm-pptx\SKILL.md`。已有同名目录时先备份旧稿和本地改动。也可只装在一个项目的 `.agents/skills/` 下。[Codex 技能使用说明](https://learn.chatgpt.com/docs/build-skills)

**作为命令行工具使用**　解压到任意工作目录，或克隆仓库。进入含 `package.json` 的目录，运行下面的命令。Windows PowerShell 如限制脚本运行，使用 `npm.cmd` 代替 `npm`。

```bash
npm ci --ignore-scripts
npm run doctor
npm run story -- make examples/mechanics/mechanics.docx --review examples/mechanics/review.json --art-dir examples/mechanics/illustrations --offline --mobile --vertical
```

打开输出目录的 `index.html` 可以逐页预览并找到本次生成的文件。新建的 `artifacts/word-story-*/result.json` 会列出成品路径。运行 `doctor` 会分别显示可用阶段。首次安装依赖需要联网，以上机械示例制作阶段可离线完成。无需启动服务或配置模型密钥。

想用同一份 Word 复现暖色插画、窗上雨滴和借阅流程，可以先只生成静态稿。

```bash
npm run story -- make examples/night/night.docx --offline --theme warm --art-dir examples/night/illustrations --static-only
```

在 Codex 中输入下面这段话即可开始处理自己的 Word。

> 用 $llm-pptx 把附件做成一份面向同事的 8 分钟分享，约 10 页。保留原始数据和照片，没图的地方可以生成示意图。先给我可编辑的静态 PPT 和逐页总览。等我另存好，再让动态图解释关键过程，保留手动翻页，附上离线网页和带字幕的竖屏视频。

## 先改稿，再加动效

```bash
npm run story -- make "报告.docx" --offline --static-only --output "交付"
```

打开输出中的 `static`，另存为 `微调后.pptx`，保存并关闭。把下面的场景目录替换为上一步返回的 `scenes` 路径。

```bash
npm run story -- rehearse "微调后.pptx" --scenes "交付/本次目录/scenes" --output "交付"
```

在 `rehearsal.html` 里试讲。点动作时间，再在对应句子下点“取此刻”，把这句话对准动作。保存为 `talk.json`。把实际讲稿和已复核的公开署名文件路径填入下方命令。

```bash
npm run story -- animate "微调后.pptx" --scenes "交付/本次目录/scenes" --captions "talk.json" --audience --credits "公开署名.md" --vertical --output "交付"
```

不改字幕可省略 `--captions "talk.json"`。只在自己电脑试放时，把 `--audience --credits "公开署名.md"` 换成 `--mobile` 即可。打开新生成的排练页可对照影片微调，再次导出时沿用已保存的 PPTX。

- **现场讲解**用 `story.pptx`。标题和文字走原生时间轴，持续运动用透明循环动图。需要客户端支持 GIF 放映。另有只用原生动画的 `animated.pptx`。
- **在 PPT 里播放完整画面**可在 `animate` 命令加 `--mode video`。用 `static.pptx` 继续改稿，定稿后再生成。嵌入的每段影片都是一个整体，支持情况见[设备与实测](docs/compatibility.md)。
- **核对两个版本**用 `npm run story -- revisions "原稿/audience.zip" "改稿/audience.zip" --output "交付"`。两版需有相同的可见页码、场景类型和逐页时长。可试用上表的夜读观众包与[改表后的观众包](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.6.0/llm-pptx-0.6.0-edited-audience.zip)。
- **互动讲解**用 `player.html`。← → 翻页，空格暂停，G 选页，A 连播。V 开关字幕，C 逐步讲解，3 进入当前页的互动功能。这些交互仅在网页提供。
- **对外分享**可用 `audience.zip`，只含轻量网页、视频、字幕、使用说明、许可、校验清单以及选定的署名。包内不放 Word、PPTX 和讲者备注。请先核对画面、字幕、照片与授权。命令只在本机生成文件。
- **只有现成 PPTX** 时运行 `npm run story -- animate "已有.pptx" --mode native`。原有动画和隐藏页默认保留。替换了底图或数据后应核对匹配报告，数据图需从新数据重新生成。

## 照片、模型和其他场景

| 想做的事 | 入口 |
| --- | --- |
| 给照片或产品图配版 | `make` 加 `--library "图片目录"` 或 [带署名的图库清单](examples/starlink-film/gallery.json) |
| 给缺图的页面生成插画 | `extract` 或 `check` 导出配图任务，生图工具按页完成后用 `--art-dir` 读入。[咖啡示例清单](examples/coffee/illustrations/brief.json) |
| 在线查图 | `make` 加 `--online`，向 Wikimedia 发送简短的关键词。核查作者、许可和画面。默认离线 |
| 比较 Codex 和 DeepSeek 等模型的分镜 | 按同一份 `review.schema.json` 提交多份 JSON，用 `check`、`compare` 核对段落、数字、遗漏与重复。需要保留所有原表和编号步骤时加 `--strict`。模型服务由使用者自行选择 |
| 看星链如何把海上的照片送回岸上 | `npm run story -- demo --mobile --vertical`。12 页，首次下载[登记的图片及地球纹理](examples/starlink-film/assets.json)。缓存完整后可加 `--offline` |
| 在浏览器中手动编辑和导入 PDF | 完整仓库提供[本地网页工作台](docs/web-workbench.md)。仅该工作台的可选模型功能需要独立配置 |

命令行会按文档标题、正文和表格取材。跨段落的叙述改写、事实扩展和创意选图由当前对话里的助手或人工审校完成。题材没有匹配的原理动画时使用普通图文页。位图中的图形不能逐个编辑。参见[场景选择](docs/word-story.md#场景选择)及[测试范围](docs/compatibility.md)。

## 参与与许可

[变更记录](CHANGELOG.md) · [参与开发](CONTRIBUTING.md) · [反馈前的资料检查](SECURITY.md) · [下载与校验文件](https://github.com/zcx-666666-zcx/llm-pptx/releases/tag/v0.8.0)

原创部分采用 [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE)，标识为 `LicenseRef-MITNC-1.0`。第 2 条排除 Anthropic 及条款定义的相关主体，第 2(c) 条说明独立用户为自身目的选择工具的范围。该限制与 [OSI 开源定义第 5 条](https://opensource.org/osd)不相符，本项目按**源码公开（source-available）**分发。第三方库、模板与图片遵循[各自的许可和署名](THIRD_PARTY_NOTICES.md)。
