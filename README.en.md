# llm-pptx

[中文说明](README.md) · [Download the skill](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.2.0/llm-pptx-0.2.0-skill.zip) · [Watch the 40-second reel](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.2.0/llm-pptx-0.2.0-preview.mp4) · [Release files and checksums](https://github.com/zcx-666666-zcx/llm-pptx/releases/tag/v0.2.0)

Turn a Word document into an editable presentation. Review the static deck, make your own changes, then animate the saved layout. Take a PowerPoint file to the podium, teach from an interactive web page, or share a silent H.264 video.

![Clips from the logistics, science and coffee examples](docs/demo/overview.gif)

## Try a presentation

Unzip an example and open `player.html` in a browser. Try `preview-mobile.mp4` on a phone. Each download also includes the Word document, the editable deck, both presentation variants and the matching scene library. The sample copy, controls, editing prompts and CLI messages are in Chinese.

- [A parcel on the night shift](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.2.0/llm-pptx-0.2.0-dispatch.zip) uses simulated operations data. Rotate a sorter, then tap a row to inspect the matching moment on a chart.
- [Where sunlight goes](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.2.0/llm-pptx-0.2.0-energy.zip) follows evaporation, wind turbines and rooftop power. Toggle the circuit on the last slide.
- [The first cup](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.2.0/llm-pptx-0.2.0-coffee.zip) combines four AI-generated illustrations of a fictional cafe with a procedural cutaway of a pour-over dripper.

In the browser, use the arrow keys to advance, Space to pause, G to browse slides and A for continuous playback. On supported pages, C steps through data or process states. Press 3 to rotate a 3D model by dragging, then 0 to reset. These interactive controls are part of the standalone HTML player. Video remains available when WebGL is unavailable.

## Create your own

Use Node.js 22.16 or newer. Making an editable deck requires [GenOffice with its CLI](https://github.com/genspark-ai/genoffice/releases). For motion media, install [FFmpeg](https://ffmpeg.org/download.html) with libx264, palettegen and xfade, plus ffprobe. These tools are installed separately. The included examples use Chinese fonts. Check line wrapping on the destination device.

Extract the skill archive or clone the repository. To let Codex discover the skill, put its `llm-pptx` directory under `$HOME/.agents/skills/` or your project's `.agents/skills/`. See [Build skills](https://learn.chatgpt.com/docs/build-skills). In the directory containing `package.json`, run the following commands. In Windows PowerShell, `npm.cmd` works when the npm PowerShell shim is disabled.

```bash
npm ci --ignore-scripts
npm run doctor
npm run story -- make examples/dispatch/dispatch.docx --offline --mobile
```

The initial package installation requires registry access. The three examples above can then run offline. No model key or server is required. For your own file, start with the static version.

```bash
npm run story -- make "report.docx" --static-only --offline --output "out"
```

Read the returned paths. Save your changes in a separate PPTX, close the editor and pass the corresponding `scenes` directory. Replace the example path below with the actual path printed by the previous command.

```bash
npm run story -- animate "edited.pptx" --scenes "out/your-run/scenes" --mobile --output "out"
```

`story.pptx` combines native object timing with looping GIF layers. `animated.pptx` uses native animation only. Page advancement is manual. Use slideshow mode. The two video files and standalone HTML files come in 1080p and 720p versions. Existing presentations without scene files can use `animate "deck.pptx" --mode native`. Complex objects, hidden slides and existing animations are preserved by default. Rendered illustrations are raster layers. Update the source data and regenerate when chart values change.

## Direct the story

- `extract` writes source blocks, an editable review, a JSON schema, a model prompt, a scene plan and an artwork brief. The CLI extracts content locally. A human or the chosen assistant supplies narrative edits and any new facts, with sources.
- `check` validates one proposed JSON review. `compare` compares two to eight proposals against the same Word file. Proposals cannot specify arbitrary local artwork paths. Source alignment checks still require an editorial review.
- `--library` accepts a photo folder or a credited collection. `--online` enables short keyword lookups on Wikimedia. `--art-dir` imports numbered generated pictures alongside their matching `brief.json`. Image generation is performed separately by your chosen tool. Use `--theme warm` for the visual treatment in the coffee example.
- `npm run story -- demo --mobile` builds the 12-page Starlink story. The first run downloads the images and textures listed in [the asset manifest](examples/starlink-film/assets.json).

For more, see the [Chinese manual](docs/word-story.md), [device matrix](docs/compatibility.md), [local workbench](docs/web-workbench.md) and [contributing guide](CONTRIBUTING.md). Do not share the entire working directory. It can contain original text, notes, local paths and intermediate assets.

## License

Original project materials are distributed under [MIT + NO CLAUDE (MITNC-1.0)](LICENSE), identified as `LicenseRef-MITNC-1.0`. Section 2 excludes Anthropic and defined related parties. Section 2(c) describes independent users' choice of tools for their own purposes. This is **source-available** software. The exclusion conflicts with [section 5 of the Open Source Definition](https://opensource.org/osd). See [third-party notices](THIRD_PARTY_NOTICES.md) for separate terms.
