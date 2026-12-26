# llm-pptx · 从 Word 到动态演示

[English](README.en.md)　·　[下载技能](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.2.0/llm-pptx-0.2.0-skill.zip)　·　[观看 40 秒样片](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.2.0/llm-pptx-0.2.0-preview.mp4)　·　[使用手册](docs/word-story.md)　·　[设备与操作](docs/compatibility.md)

先把一份 Word 做成可以修改的 PowerPoint。等讲者改好标题、照片和叙述顺序，再为保存后的版面编排动画。一份稿件可以用来现场放映、在网页上交互讲解，也能导出手机视频。

![物流分拣、订单走势、水循环与手冲咖啡四个片段，截自程序导出的视频](docs/demo/overview.gif)

## 先看成品

下载任意一个示例包，解压后打开 `player.html`。想在手机上直接看，可以播放 `preview-mobile.mp4`。观看样片无需安装创作工具。

| 示例 | 可以试什么 | 下载 |
| --- | --- | --- |
| 一只包裹的夜班 · 7 页 | 在第一页拖动 3D 分拣机，沿路线逐站讲解。在折线、占比、漏斗和等待时长页点击表格中的一行 | [物流示例](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.2.0/llm-pptx-0.2.0-dispatch.zip) |
| 阳光的去向 · 5 页 | 看水汽凝结、风机旋转与光伏并网。在最后一页按 C，让开关断开或闭合 | [教学示例](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.2.0/llm-pptx-0.2.0-energy.zip) |
| 开店前的第一杯 · 5 页 | 从四幅 AI 生成图走进一间虚构咖啡店。在第 4 页按 C，观察热水经过粉层和滤纸 | [品牌故事](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.2.0/llm-pptx-0.2.0-coffee.zip) |

每个包都有 Word、静态稿、两种动态 PPTX、两种清晰度的网页和视频，以及配套场景文件。物流数据是为教学编写的模拟值。程序绘制的运动用于解释原理。上述预览视频由项目合成，实际放映取决于客户端。

## 制作第一份演示

使用 [Node.js](https://nodejs.org/) 22.16 或更新版本。制作可编辑稿需要 [GenOffice 及其 CLI](https://github.com/genspark-ai/genoffice/releases)。要导出动态媒体，另装含 libx264 的 [FFmpeg 与 ffprobe](https://ffmpeg.org/download.html)。只提取文稿、校对分镜时，安装 Node.js 和项目依赖即可。

**作为 Codex 技能使用**　解压[技能包](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.2.0/llm-pptx-0.2.0-skill.zip)，把其中的 `llm-pptx` 文件夹放在用户主目录的 `.agents/skills/` 下。检查 `~/.agents/skills/llm-pptx/SKILL.md` 存在，Windows 对应 `%USERPROFILE%\.agents\skills\llm-pptx\SKILL.md`。已有同名目录时先备份旧稿和本地改动。也可只装在一个项目的 `.agents/skills/` 下。[Codex 技能使用说明](https://learn.chatgpt.com/docs/build-skills)

**作为命令行工具使用**　解压到任意工作目录，或克隆仓库。进入含 `package.json` 的目录，运行下面的命令。Windows PowerShell 如限制脚本运行，使用 `npm.cmd` 代替 `npm`。

```bash
npm ci --ignore-scripts
npm run doctor
npm run story -- make examples/dispatch/dispatch.docx --offline --mobile
```

新建的 `artifacts/word-story-*/result.json` 会列出成品路径。运行 `doctor` 会分别显示可用阶段。首次安装依赖需要联网，以上物流示例制作阶段可离线完成。无需启动服务或配置模型密钥。

在 Codex 中输入下面这段话即可开始处理自己的 Word。

> 用 $llm-pptx 把附件做成一份面向同事的 8 分钟分享，约 10 页。保留原始数据和照片，没图的地方可以生成示意图。先给我可编辑的静态 PPT 和逐页总览。等我另存好，再让动态图解释关键过程，保留手动翻页，附上离线网页和手机视频。

## 先改稿，再加动效

```bash
npm run story -- make "报告.docx" --offline --static-only --output "交付"
```

打开输出中的 `static`，另存为 `微调后.pptx`，保存并关闭。把下面的场景目录替换为上一步返回的 `scenes` 路径。

```bash
npm run story -- animate "微调后.pptx" --scenes "交付/本次目录/scenes" --mobile --output "交付"
```

- **现场讲解**用 `story.pptx`。标题和文字走原生时间轴，持续运动用透明循环动图。需要客户端支持 GIF 放映。另有只用原生动画的 `animated.pptx`。
- **互动讲解**用 `player.html`。← → 翻页，空格暂停，G 选页，A 连播。看到按钮时，按 3 进入三维视角，按 C 切换讲解步骤。三维与逐项操作仅在网页提供。
- **对外分享**可选 `preview.mp4` 或 `preview-mobile.mp4`，分别为 1080p 和 720p，无音轨。`player-mobile.html` 竖屏重排可见正文和表格。
- **只有现成 PPTX** 时运行 `npm run story -- animate "已有.pptx" --mode native`。原有动画和隐藏页默认保留。替换了底图或数据后应核对匹配报告，数据图需从新数据重新生成。

## 照片、模型和其他场景

| 想做的事 | 入口 |
| --- | --- |
| 给照片或产品图配版 | `make` 加 `--library "图片目录"` 或 [带署名的图库清单](examples/starlink-film/gallery.json) |
| 给缺图的页面生成插画 | `extract` 或 `check` 导出配图任务，生图工具按页完成后用 `--art-dir` 读入。[咖啡示例清单](examples/coffee/illustrations/brief.json) |
| 在线查图 | `make` 加 `--online`，向 Wikimedia 发送简短的关键词。核查作者、许可和画面。默认离线 |
| 比较 Codex 和 DeepSeek 等模型的分镜 | 按同一份 `review.schema.json` 提交多份 JSON，用 `check`、`compare` 核对段落、数字、遗漏与重复。模型服务由使用者自行选择 |
| 看星链如何把海上的照片送回岸上 | `npm run story -- demo --mobile`。12 页，首次下载[登记的图片及地球纹理](examples/starlink-film/assets.json)。缓存完整后可加 `--offline` |
| 在浏览器中手动编辑和导入 PDF | 完整仓库提供[本地网页工作台](docs/web-workbench.md)。仅该工作台的可选模型功能需要独立配置 |

命令行会按文档标题、正文和表格取材。跨段落的叙述改写、事实扩展和创意选图由当前对话里的助手或人工审校完成。题材没有匹配的原理动画时使用普通图文页。位图中的图形不能逐个编辑。参见[场景选择](docs/word-story.md#场景选择)及[测试范围](docs/compatibility.md)。

## 参与与许可

[变更记录](CHANGELOG.md) · [参与开发](CONTRIBUTING.md) · [反馈前的资料检查](SECURITY.md) · [下载与校验文件](https://github.com/zcx-666666-zcx/llm-pptx/releases/tag/v0.2.0)

原创部分采用 [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE)，标识为 `LicenseRef-MITNC-1.0`。第 2 条排除 Anthropic 及条款定义的相关主体，第 2(c) 条说明独立用户为自身目的选择工具的范围。该限制与 [OSI 开源定义第 5 条](https://opensource.org/osd)不相符，本项目按**源码公开（source-available）**分发。第三方库、模板与图片遵循[各自的许可和署名](THIRD_PARTY_NOTICES.md)。
