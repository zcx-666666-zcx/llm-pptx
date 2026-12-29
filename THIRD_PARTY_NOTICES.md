# 开源来源与许可

原创部分使用 [MIT + NO CLAUDE（MITNC-1.0）](LICENSE)。下列第三方组件、原有许可声明和已授权的媒体分别遵循各自条款。Word 工作流通过本机 GenOffice 创建静态稿。独立的网页工作台使用 PptxGenJS 和 ppt-master 的 6 个 MIT 版式 SVG 及设计说明。

| 组件 | 用途 | 许可证 | 上游 |
| --- | --- | --- | --- |
| ppt-master / presentation_core | 部分版式源码、坐标与原生版式参考 | MIT | https://github.com/hugohe3/ppt-master/tree/b113d23720260c411ee47b2b05a73615f954deeb |
| PptxGenJS 4.0.1 | 原生可编辑 PPTX 生成 | MIT | https://github.com/gitbrent/PptxGenJS |
| JSZip 3.10.1 | PPTX/DOCX 文件包读取与保存 | MIT / GPL-3.0，按 MIT 使用 | https://github.com/Stuk/jszip |
| @xmldom/xmldom 0.9.12 | 按命名空间读取与修改 XML | MIT | https://github.com/xmldom/xmldom |
| pdf-parse 2.4.5 | 提取 PDF 文字 | Apache-2.0 | https://github.com/mehmet-kozan/pdf-parse |
| Express 5.1.0 | 本地 HTTP 服务 | MIT | https://github.com/expressjs/express |
| Multer 2.5.0 | 内存文件上传 | MIT | https://github.com/expressjs/multer |
| Zod 4.6.7 | 输入和模型输出校验 | MIT | https://github.com/colinhacks/zod |
| @napi-rs/canvas 0.1.80 | 场景绘制、像素对照与前景合成 | [MIT](licenses/napi-rs-canvas.MIT.txt) | https://github.com/Brooooooklyn/canvas |
| omggif 1.0.10 | GIF 增量帧写入与回读 | [MIT](licenses/omggif.MIT.txt) | https://github.com/deanm/omggif |

《末班车后的书房》使用虚构的社区设计方案、模拟数据和三张由 OpenAI 图像工具生成的插画。雨丝、玻璃水滴、阅读区小景、借阅步骤、图表和时钟由本项目代码绘制。见 [示例说明](examples/night/credits.md)。

Word 演示流程通过本机命令调用 GenOffice、FFmpeg 和 ffprobe。仓库不分发这些程序。星链示例的照片、纹理、作者与许可逐项列在 [assets.json](examples/starlink-film/assets.json)，事实来源见 [story.js](examples/starlink-film/story.js) 中的 references。其他文档的配图记录保存在每次运行的 assets.json 和讲者备注中。

PptxGenJS 的完整 MIT 声明保存在 `licenses/PptxGenJS.MIT.txt`。其他依赖随 npm 包保留自己的 LICENSE / NOTICE；分发包含依赖的版本时需一起保留。具体版本和依赖完整性由 `package-lock.json` 锁定。

`image-size` 通过 npm overrides 固定到 2.0.4，避免安装 PptxGenJS 默认依赖范围中有已知漏洞的版本。原生图片和表格的回归测试覆盖了相关生成路径。使用 `npm audit --omit=dev` 复查依赖状态。

开发环境另用 [Playwright Core](https://github.com/microsoft/playwright)（Apache-2.0）验证网页播放。浏览器和开发依赖不随技能分发。完整的技能包依赖、示例生成图及摄影署名见[运行依赖与图片说明](docs/skill-notices.md)。

`third_party/ppt-master/LICENSE` 保留 Hugo He 的完整 MIT 声明，原样源模板放在相邻目录；派生几何数据位于 `public/core-templates.js`，可通过 `scripts/import-core-templates.js` 重新生成。选择依据、固定版本和实际使用范围见 `docs/open-source-design.md`。
