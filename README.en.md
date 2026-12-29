# llm-pptx

[中文说明](README.md) · [Download the skill](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.4.1/llm-pptx-0.4.1-skill.zip) · [One-minute reel](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.4.1/llm-pptx-0.4.1-preview.mp4) · [Portrait reel](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.4.1/llm-pptx-0.4.1-portrait.mp4) · [Release files and checksums](https://github.com/zcx-666666-zcx/llm-pptx/releases/tag/v0.4.1)

Start with a Word document. Review an editable slide deck and save your changes. Then animate a signal as it moves between satellites, turn the small gear by hand, or point to the exact order count behind a change in a graph.

![Four animated mechanisms from the exported presentation](docs/demo/mechanics.gif)

## Try a presentation

**[Download the five-film showcase · 69 MiB](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.4.0/llm-pptx-0.4.0-showcase.zip)**. Extract the entire ZIP and open `index.html` to watch all 35 slides in 4 minutes 51 seconds. Search for `滤纸` to jump to the pour-over cutaway. Open the interactive player on the same slide. The Chinese demos include subtitles and silent portrait videos.

![Offline showcase with five presentations and subtitle search](docs/demo/showcase.jpg)

[Download the updated rehearsal editors](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.4.1/llm-pptx-0.4.1-rehearsals.zip) for all five examples. Open a topic’s `rehearsal.html` to rehearse offline. The editors in the original archives below can show black or the previous slide at a cut. The updated pages show the chosen slide while paused. Drag the timeline to inspect the actual transition frame. Video, timing and source decks are unchanged.

To watch, unzip an audience package and open `player-mobile.html` locally. To edit, download a full example. It includes the Word document, static deck, two animated PPTX versions, a rehearsal editor, HTML players, videos, subtitles, credits and matching scene files. The examples, captions, controls and CLI messages are in Chinese.

| Presentation | In the HTML player | Audience | Full example |
| --- | --- | --- | --- |
| Starlink · 12 slides · 101s | Step through the satellite handover on slide 6. Adjust both distances on slide 9 to estimate signal travel time | [Watch](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-starlink-audience.zip) | [Edit](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-starlink.zip) |
| Mechanical motion · 6 slides · 52s | On slides 2–5, press 3 and drag the driving wheel. Try J and L for fine adjustments | [Watch](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-mechanics-audience.zip) | [Edit](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-mechanics.zip) |
| A parcel on the night shift · 7 slides · 57s | Rotate the sorter. Compare two rows of simulated operations data on slides 3–6 | [Watch](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-dispatch-audience.zip) | [Edit](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-dispatch.zip) |
| Pour-over coffee · 5 slides · 37s | Slide 4 follows the water through the filter and into the carafe | [Watch](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.4.0/llm-pptx-0.4.0-coffee-audience.zip) | [Edit](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.4.0/llm-pptx-0.4.0-coffee.zip) |
| Where sunlight goes · 5 slides · 44s | Follow falling rain on slide 2 and test the switch sequence on slide 5 | [Watch](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.4.0/llm-pptx-0.4.0-energy-audience.zip) | [Edit](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.4.0/llm-pptx-0.4.0-energy.zip) |

Use the arrow keys to advance, Space to pause, G to browse slides, V to toggle captions and A for continuous playback. Where available, C steps through a process and 3 opens the page's interactive view. These controls belong to the browser player. On phones that limit local HTML, play `preview-vertical.mp4` directly.

![Frames from three exported portrait videos](docs/demo/mobile.jpg)

[Watch Starlink in portrait](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-starlink-vertical.mp4) · [Photo and reference credits](docs/demo/starlink-credits.md) · Other offline examples cover [energy](examples/energy/energy.md) and [coffee brewing](examples/coffee/coffee.md).

## Create your own

Use Node.js 22.16 or newer. Making an editable deck requires [GenOffice with its CLI](https://github.com/genspark-ai/genoffice/releases). For motion media, install [FFmpeg](https://ffmpeg.org/download.html) with libx264, palettegen and xfade, plus ffprobe. These tools are installed separately. The included examples use Chinese fonts. Check line wrapping on the destination device.

Extract the skill archive or clone the repository. To let Codex discover the skill, put its `llm-pptx` directory under `$HOME/.agents/skills/` or your project's `.agents/skills/`. See [Build skills](https://learn.chatgpt.com/docs/build-skills). In the directory containing `package.json`, run the following commands. In Windows PowerShell, `npm.cmd` works when the npm PowerShell shim is disabled.

```bash
npm ci --ignore-scripts
npm run doctor
npm run story -- make examples/mechanics/mechanics.docx --review examples/mechanics/review.json --art-dir examples/mechanics/illustrations --offline --mobile --vertical
```

The initial package installation requires registry access. This mechanical example can then run offline. No model key or server is required. For your own file, start with the static version.

```bash
npm run story -- make "report.docx" --static-only --offline --output "out"
```

Read the returned paths. Save your changes in a separate PPTX, close the editor and pass the corresponding `scenes` directory. Replace the example path below with the actual path printed by the previous command.

```bash
npm run story -- rehearse "edited.pptx" --scenes "out/your-run/scenes" --output "out"
```

Open `rehearsal.html` and save your edited captions to `talk.json`. Substitute the actual paths for the caption file and the attribution file you reviewed for distribution.

```bash
npm run story -- animate "edited.pptx" --scenes "out/your-run/scenes" --captions "talk.json" --audience --credits "credits.md" --vertical --output "out"
```

`story.pptx` combines native object timing with looping GIF layers. `animated.pptx` uses native animation only. Page advancement is manual. Use slideshow mode. The silent horizontal videos and offline players come in 1080p and 720p. Portrait video is 720×1280 with captions burned in. When the horizontal preview fits within 32 MiB, the new rehearsal page embeds a copy for synchronized editing. You can adjust captions against the video, save them and repeat the last command. Existing presentations without scene files can use `animate "deck.pptx" --mode native`. Complex objects, hidden slides and existing animations are preserved by default. Rendered illustrations are raster layers. Update the source data and regenerate when chart values change.

To use automatic captions, omit `--captions "talk.json"`. To keep only local presentation files, replace `--audience --credits "credits.md"` with `--mobile`. The optional `audience.zip` includes the mobile web player, small video, subtitles, instructions, license, checksums and selected credits. It also includes portrait video when requested. It excludes the source documents and speaker notes. Review the visible content before sharing. The command creates a ZIP locally.

## Build your own showcase

Pass the original audience ZIPs in playback order. Each must be a trusted, original audience export. The command checks the file list, checksums, installed player template, MP4 metadata and both subtitle formats. It requires ffprobe and uses FFmpeg for portrait covers.

```bash
npm run story -- showcase "class-one/audience.zip" "class-two/audience.zip" --title "Workshop" --output "out"
```

Open `offline/index.html` to review the result. Share the entire `showcase.zip` after checking permissions and credits. The viewer accepts 1–12 audience archives, each up to 256 MiB, with a 1.9 GB total file limit. The Starlink, mechanics and parcel links point to verified 0.3.1 exports that also work with this release.

## Direct the story

- `extract` writes source blocks, an editable review, a JSON schema, a model prompt, a scene plan and an artwork brief. The CLI extracts content locally. A human or the chosen assistant supplies narrative edits and any new facts, with sources.
- `check` validates one proposed JSON review. `compare` compares two to eight proposals against the same Word file. Proposals cannot specify arbitrary local artwork paths. Source alignment checks still require an editorial review.
- `--library` accepts a photo folder or a credited collection. `--online` enables short keyword lookups on Wikimedia. `--art-dir` imports numbered generated pictures alongside their matching `brief.json`. Image generation is performed separately by your chosen tool. Use `--theme warm` for the visual treatment in the coffee example.
- `npm run story -- demo --mobile --vertical` builds the 12-page Starlink story. The first run downloads the images and textures listed in [the asset manifest](examples/starlink-film/assets.json).

For more, see the [Chinese manual](docs/word-story.md), [device matrix](docs/compatibility.md), [local workbench](docs/web-workbench.md) and [contributing guide](CONTRIBUTING.md). Do not share the entire working directory. It can contain original text, notes, local paths and intermediate assets.

## License

Original project materials are distributed under [MIT + NO CLAUDE (MITNC-1.0)](LICENSE), identified as `LicenseRef-MITNC-1.0`. Section 2 excludes Anthropic and defined related parties. Section 2(c) describes independent users' choice of tools for their own purposes. This is **source-available** software. The exclusion conflicts with [section 5 of the Open Source Definition](https://opensource.org/osd). See [third-party notices](THIRD_PARTY_NOTICES.md) for separate terms.
