# 参与开发

使用 Node.js 22.16 或更新版，在仓库根目录运行开发检查。精简技能 ZIP 只包含运行演示需要的文件。

```bash
npm ci --ignore-scripts
npm run check
npm run skill:pack
```

`npm run check` 覆盖网页工作台、文档提取、分镜校对、媒体合成、编辑保护和打包。历史影片实验有单独的 `npm run test:legacy-cinematic`。命令行入口在 `scripts/word-story.mjs`，工作流在 `src/story/workflow.js`。改动运行依赖时同步 `package-lock.json`、`scripts/pack-skill.mjs` 的清单和第三方声明，实际解压安装一次。

## 给新题材增加动画

1. 在 `src/story/direction.js` 写清场景、时长和所需的文稿证据。覆盖否定句、同名词、缺失数据和无法匹配的情况。
2. 用 `src/story/layout.js` 为原生文字、图片和表格留出空间。绘制的画面只负责需要运动或不必拆开的部分。确认它从起点到终点都不会穿过标题或关键数据。
3. 在 `src/story/visuals.js` 注册场景。使用 `stage` 和 `loop`，同一输入、相位和资源应得到相同结果。为各阶段留可观察的差异，检查循环首尾、暂停、跳转、原生动画时间和移动版。
4. 把交互时刻写进 `src/story/player.js` 的 `topicCues`。用 `src/story/reflow.js` 的 `activeLabel` 检查手机与排练页是否在相同帧切换。更新 `src/story/portrait.js` 时，遇到非预期图层保留整页。测试循环起点不在第一个动作的页面。
5. 在 `tests/` 加入正反例。如果新增模块或新示例，加入分发白名单。保持文档、模型输出、图片路径和日志的使用范围清晰。
6. 说明如何复现、依赖版本、实际观察和仍待验证的设备。用虚构的文稿和数据，或明确可分发的图片。公开附件前检查讲者备注、文件属性、图片署名和授权。

## 实测制作入口

在完整源码中选择可信制作目录。执行 `npm run proof:entry -- "成品/index.html" --engine chrome`。可选 `webkit`、`msedge`。脚本在断网的桌面和触控窗口检查文件位置、选页和可用的放映与排练入口。带视频时还核对起播点、分辨率和片尾重播。桌面检查会在浏览器的临时上下文中请求静态文件。`openedLocalLink` 表示浏览器另开本地链接，`download` 表示取得了下载文件。两者都不能证明系统 Office 已完成放映。

## 实测播放器

先用 `npm run story -- make examples/dispatch/dispatch.docx --offline --mobile` 生成样片。只测试自己生成且可信的网页。把路径替换为输出中的 `player` 或 `mobilePlayer`。

```bash
npm run proof:player -- "player.html" --engine chrome --play-through
npm run proof:player -- "player-mobile.html" --engine msedge
```

这两条命令使用电脑上已有的 Chrome 或 Edge。要另外测 Playwright 的 WebKit 构建，可运行 `npx playwright-core install webkit`，再指定 `--engine webkit`。这一安装会下载浏览器。测试脚本在无网络的浏览器上下文里打开本地文件，检查五个窗口尺寸、翻页、解码、减少动态效果、可用的逐项讲解和三维切换。`--play-through` 另在 1280 × 720 窗口连续播放并记录每一页和末页停播情况。

对可信的 `revisions.html`，运行 `npm run proof:revisions -- "成品/revisions.html" --engine chrome --play-through`。可改为 `msedge` 或 `webkit`。脚本在离线视口下检查五种显示方式、逐页定位、拖动后的最终帧、像素差异和字幕。连播时核对页序、最后一帧和浏览器的掉帧统计。用 `--play-only` 只重测连播。若不同回调时间点超过总帧数减去报告掉帧数，`frameWarnings` 会保留两项读数。此时用相同引擎直接播放 `pair.mp4` 做对照，另行核对目标屏幕。实际 PPTX 放映另行记录客户端、进入页面后的变化、循环和翻页。脚本只测试本地网页。

对 3 页及以上的演示，脚本还会连按 19 次方向键。在 `viewports[].navigation` 查看切页期间的峰值。0.5.0 播放器在任一时刻只保留一个视频元素，转场最多同时保留两页。较早版本可能不满足这一项。

报告和截图位于新建的 `artifacts/player-proof-*`。查看截图中的断行、遮挡和配色。录入测试结果时要写清使用的是模拟窗口、浏览器引擎还是真实设备。PPTX 另在目标客户端放映检查。

`--play-only` 只复查连续播放。可在电脑没有其他编码任务时复测。有字幕时，脚本会打开 CC，逐页核对实际出现的字幕与播放器内的讲稿。连续同文在同一页只算一次。`captionChanges` 记录内容变化次数。`frameWarnings` 列出浏览器掉帧、计帧与文件不一致或回调不全的页码。`lastPresentedFrames` 是最后一次回调时提交合成的累计帧数，`unobservedBetweenCallbacks` 是相邻回调之间未逐帧回报的提交数。只把 `dropped` 当作浏览器报告的掉帧数。结合 `largestStepMs` 和 `longestCallbackIntervalMs` 分别查看媒体时间跨度与回调间隔。这些记录不能换算成屏幕的实测刷新率。

### 排练与字幕

在完整源码里，指定自己生成的排练页，旁边保留对应的 `talk.json`。

```bash
npm run proof:rehearsal -- "成品/rehearsal.html" --page 5 --engine chrome
```

`--page` 指保存的 PPTX 中的页码。推荐夜读或物流第 5 页、机械第 2 页或星链第 6 页。脚本使用桌面和两种触控窗口，检查动作定位、时间编辑、撤销、静态与影片切换、拖动对照和片尾重播。每个窗口都会下载并核对修改后的 JSON、SRT 与 VTT。只有页面含相应动作点且字幕间距足够时才自动验证「取此刻」，请核对报告里的 `snapped`。报告及截图位于新建的 `artifacts/rehearsal-proof-*`。这些测试可能记录演示中的文字或图片，发布前单独核对。

核对讲稿迁移时，把同一次输出的 `talk.json`、`caption-review.json` 和 `rehearsal.html` 放在一起。用星链排练包第 6 页复测，脚本会切换两版字幕并核对同一个时间点，检查切换时的导出、采用后下载和撤销。只更改了表格或出现重复背景时，确认旧字幕没有进入新的讲稿。

## 许可

请确认提交的代码和素材可以按[项目许可](LICENSE)或清晰标明的第三方条款公开。未经授权的字体、模板、客户文件和本机缓存请保留在本地。
