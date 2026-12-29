# 第三方许可与图片来源

仓库原创部分的许可见 `LICENSE` 中的 MIT + NO CLAUDE License (MITNC-1.0)。下列软件和素材各自保留原条款。使用者的 Word、照片、演讲稿及其权利归属按各自授权处理。

## 工具与依赖

安装包提供源码和 npm 锁文件。`npm ci --ignore-scripts` 从 npm 安装依赖。分发已安装的依赖时保留各包附带的 LICENSE 和 NOTICE。

| 运行依赖 | 用途 | 许可 |
| --- | --- | --- |
| [@napi-rs/canvas](https://github.com/Brooooooklyn/canvas) | 绘图、解码与像素检查 | MIT，另见 `licenses/napi-rs-canvas.MIT.txt` |
| [omggif](https://github.com/deanm/omggif) | 循环动图的读写和逐帧抽查 | MIT，另见 `licenses/omggif.MIT.txt` |
| [image-size](https://github.com/image-size/image-size) | 图片格式及尺寸检查 | MIT |
| [@xmldom/xmldom](https://github.com/xmldom/xmldom) | 处理文档 XML | MIT |
| [JSZip](https://github.com/Stuk/jszip) | 读写 Office 文档压缩包 | 按 MIT 使用 |
| [Zod](https://github.com/colinhacks/zod) | 检查输入和分镜格式 | MIT |

[GenOffice](https://github.com/genspark-ai/genoffice) 与 [FFmpeg、ffprobe](https://ffmpeg.org/legal.html) 由使用者单独安装，不随技能分发。FFmpeg 的许可取决于安装的构建选项和编码器。字体使用目标设备已有的字体。各商标属于各自权利人。

## 示例

- 《末班车后的书房》使用虚构的社区设计方案、模拟数据和三张由 OpenAI 图像工具生成的插画。雨丝、玻璃水滴、阅读区小景、借阅步骤、图表和时钟由本项目代码绘制。详见 `examples/night/credits.md`。
- 《转一圈，能做什么？》的工坊开场和结尾使用 OpenAI Image 生成。齿轮、皮带、齿条和曲柄滑块由代码按示意几何绘制。原理资料见 `examples/mechanics/review.json`。插图中的零件仅供示意。
- 《一只包裹的夜班》使用虚构站点和模拟数据。《阳光的去向》为教学示意，参考资料在 `examples/energy/review.json`。这两套示例的场景由本项目的代码绘制。
- 《开店前的第一杯》讲述一家虚构咖啡店开门前的故事。四张配图使用 OpenAI Image 生成，作为示意随样例提供，未使用真实品牌或门店照片。滤杯剖面使用程序绘制。
- `examples/starlink-film/deployment.jpg` 与随附 Word 内相同的照片来自 [Official SpaceX Photos](https://commons.wikimedia.org/wiki/File:Starlink_Mission_(47926144123).jpg)，按 [CC0](https://creativecommons.org/publicdomain/zero/1.0/) 提供。
- 星链演示另有按需下载的素材。`examples/starlink-film/assets.json` 记录拍摄者、来源链接、许可及文件摘要。CC BY 4.0 照片的作者包括 ImagePerson 和 Ka23 13，分发作品时应保留署名、来源、[许可](https://creativecommons.org/licenses/by/4.0/)及改动说明。NASA 地图和照片遵循 [NASA 媒体使用指引](https://www.nasa.gov/nasa-brand-center/images-and-media/)，保留作者与来源，不暗示机构背书。
- 导出结果会对画面进行裁切、缩放、调色、投影和叠加。发布前逐项核验 `sources.md` 和实际画面，特别留意人物、地点、商标和第三方标记。
