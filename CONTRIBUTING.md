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
4. 在 `tests/` 加入正反例。如果新增模块或新示例，加入分发白名单。保持文档、模型输出、图片路径和日志的使用范围清晰。
5. 说明如何复现、依赖版本、实际观察和仍待验证的设备。用虚构的文稿和数据，或明确可分发的图片。公开附件前检查讲者备注、文件属性、图片署名和授权。

## 实测播放器

先用 `npm run story -- make examples/dispatch/dispatch.docx --offline --mobile` 生成样片。只测试自己生成且可信的网页。把路径替换为输出中的 `player` 或 `mobilePlayer`。

```bash
npm run proof:player -- "player.html" --engine chrome --play-through
npm run proof:player -- "player-mobile.html" --engine msedge
```

这两条命令使用电脑上已有的 Chrome 或 Edge。要另外测 Playwright 的 WebKit 构建，可运行 `npx playwright-core install webkit`，再指定 `--engine webkit`。这一安装会下载浏览器。测试脚本在无网络的浏览器上下文里打开本地文件，检查五个窗口尺寸、翻页、解码、减少动态效果、可用的逐项讲解和三维切换。`--play-through` 另在 1280 × 720 窗口连续播放并记录每一页和末页停播情况。

报告和截图位于新建的 `artifacts/player-proof-*`。查看截图中的断行、遮挡和配色。录入测试结果时要写清使用的是模拟窗口、浏览器引擎还是真实设备。PPTX 另在目标客户端放映检查。

## 许可

请确认提交的代码和素材可以按[项目许可](LICENSE)或清晰标明的第三方条款公开。未经授权的字体、模板、客户文件和本机缓存请保留在本地。
