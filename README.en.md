# llm-pptx

[中文说明](README.md) · [Download the skill](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.8.0/llm-pptx-0.8.0-skill.zip) · [One-minute reel](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.5.0/llm-pptx-0.5.0-preview.mp4) · [Portrait reel](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.5.0/llm-pptx-0.5.0-portrait.mp4) · [Release files and checksums](https://github.com/zcx-666666-zcx/llm-pptx/releases/tag/v0.8.0)

Start with a Word document. Review an editable slide deck and save your changes. Then animate a signal as it moves between satellites, turn the small gear by hand, or point to the exact order count behind a change in a graph.

![A reading room, the four borrowing steps and a schedule driven by the original time intervals](docs/demo/night.gif)

## Watch the satellite handover

![A stationary terminal switches between two moving satellites on slide 6](docs/demo/handoff.gif)

[Watch the nine-second clip](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.8.0/llm-pptx-0.8.0-handoff.mp4) · [Download the Starlink presentation](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.8.0/llm-pptx-0.8.0-starlink.zip) · [Download the rehearsal exercise](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.8.0/llm-pptx-0.8.0-speaker.zip) · [Image and research credits](docs/demo/starlink-credits.md)

Open `星链放映/index.html` to watch the 12-slide film, or present `story.pptx` with manual slide advance. The exercise changes the title on slide 6 and keeps 34 timed captions on the other 11 slides. In `星链排练/rehearsal.html`, choose **核对第 6 页**, then **4.050 s**. Toggle **现稿字幕** and **上次字幕** to read the two versions at the same instant. Only **沿用上次这组句子** replaces the current page’s lines. Save the JSON and pass it to `animate --captions` with the edited deck.

<details>
<summary>Compare the two scripts</summary>

![Rehearsing the old cue at 4.050 seconds on the new slide](docs/demo/speaker.jpg)

</details>

## Watch two projects offline

[Download the screening room](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.6.0/llm-pptx-0.6.0-studio.zip). Extract everything and open `放映室/index.html` in your browser. Watch the satellite handover, select a library scene, or compare two revisions. Both projects include their Word source, editable deck, slideshow with movies, lightweight interactive player, and a 720p film.

![Screening room with four chapter controls and a moving satellite link](docs/demo/screening.jpg)

## Play the PPTX in a meeting

Download [Starlink with image credits](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.6.0/llm-pptx-0.6.0-starlink-video.zip) or the [reading room presentation](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.6.0/llm-pptx-0.6.0-night-video.pptx). Start a slide show. Each slide has a self-contained H.264 movie with text, charts and continuous motion. Advance manually. Test the presentation on the target computer first. To create this version, add `--mode video` to `animate`. Edit the saved static deck and regenerate to update the movie.

## Compare two cuts at the same instant

[Download the single-file viewer](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.6.0/llm-pptx-0.6.0-revisions.html) and open it in a browser. At 18:32 the original schedule has moved on to group reading. The revision still allows people to pick a book. Play at quarter speed, drag the divider, press X for a pixel comparison or D for both versions.

![Two schedules at 18:32, with four updated cells on three slides](docs/demo/revisions.jpg)

To reproduce the comparison, download the [original audience package](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.5.0/llm-pptx-0.5.0-night-audience.zip) and the [edited package](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.6.0/llm-pptx-0.6.0-edited-audience.zip). Run `npm run story -- revisions "before.zip" "after.zip"` using their paths. Both packages need the same visible slide numbers, scene types and slide durations. FFmpeg and ffprobe are required. Check changes in pictures and typography visually.

## Try a presentation

**[Download the six-film showcase · 84 MiB](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.5.0/llm-pptx-0.5.0-showcase.zip)**. Extract the entire ZIP and open `index.html`. Play all 42 slides in 5 minutes 51 seconds or search the Chinese subtitles and open the interactive player at any slide.

[After the last train](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.5.0/llm-pptx-0.5.0-night.zip) turns a fictional reading room proposal into seven slides. The three native tables and four numbered Word paragraphs drive the seat comparison, borrowing sequence, agenda and daily visitor counts. All figures are simulated.

Extract the complete night example and open `夜读/index.html`. Select a thumbnail, then click 互动放映 to present from that slide or 排练与字幕 to rehearse. The 在文件夹中查找 section lists relative paths for browsers that preview local files. Keep the author’s folder together. Share the audience ZIP after checking the content and credits.

[Download six offline rehearsal editors](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.5.0/llm-pptx-0.5.0-rehearsals.zip). In `rehearsal.html`, select 静动对照, press play or scrub, and move the divider to compare the saved slide on the left with the movie on the right.

To watch, unzip an audience package and open `player-mobile.html` locally. To edit, download a full example. It includes the Word document, static deck, two animated PPTX versions, a rehearsal editor, HTML players, videos, subtitles, credits and matching scene files. The examples, captions, controls and CLI messages are in Chinese.

| Presentation | In the HTML player | Audience | Full example |
| --- | --- | --- | --- |
| After the last train · 7 slides · 60s | Compare seats on slide 3, follow borrowing on slide 4 and watch the 10-minute gap on slide 5 | [Watch](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.5.0/llm-pptx-0.5.0-night-audience.zip) | [Download](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.5.0/llm-pptx-0.5.0-night.zip) |
| Starlink · 12 slides · 101s | Step through the satellite handover on slide 6. Adjust both distances on slide 9 to estimate signal travel time | [Watch](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-starlink-audience.zip) | [Edit](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-starlink.zip) |
| Mechanical motion · 6 slides · 52s | On slides 2–5, press 3 and drag the driving wheel. Try J and L for fine adjustments | [Watch](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-mechanics-audience.zip) | [Edit](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-mechanics.zip) |
| A parcel on the night shift · 7 slides · 57s | Rotate the sorter. Compare two rows of simulated operations data on slides 3–6 | [Watch](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-dispatch-audience.zip) | [Edit](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-dispatch.zip) |
| Pour-over coffee · 5 slides · 37s | Slide 4 follows the water through the filter and into the carafe | [Watch](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.4.0/llm-pptx-0.4.0-coffee-audience.zip) | [Edit](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.4.0/llm-pptx-0.4.0-coffee.zip) |
| Where sunlight goes · 5 slides · 44s | Follow falling rain on slide 2 and test the switch sequence on slide 5 | [Watch](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.4.0/llm-pptx-0.4.0-energy-audience.zip) | [Edit](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.4.0/llm-pptx-0.4.0-energy.zip) |

Use the arrow keys to advance, Space to pause, G to browse slides, V to toggle captions and A for continuous playback. Where available, C steps through a process and 3 opens the page's interactive view. These controls belong to the browser player. On phones that limit local HTML, play `preview-vertical.mp4` directly.

![Frames from three exported portrait videos](docs/demo/mobile.jpg)

[Watch Starlink in portrait](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.3.1/llm-pptx-0.3.1-starlink-vertical.mp4) · [Photo and reference credits](docs/demo/starlink-credits.md) · Other offline examples cover [energy](examples/energy/energy.md) and [coffee brewing](examples/coffee/coffee.md).

![Four animated mechanisms from the exported presentation](docs/demo/mechanics.gif)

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

## Resume after a manual edit

[Download the exercise](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.7.0/llm-pptx-0.7.0-edit-kit.zip) and open `夜读改稿/index.html` after extracting it. [View the inspection](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.7.0/llm-pptx-0.7.0-inspection.html) or [play both versions together](https://github.com/zcx-666666-zcx/llm-pptx/releases/download/v0.7.0/llm-pptx-0.7.0-changes.html). The title and four cells changed across the cover, seating plan, schedule and simulated visitor counts. The new chart gives people five more minutes to choose a book.

Place the extracted `夜读改稿` directory in your installed project. Run the first command and check the returned `html`. Run the second to build a new deck and videos.

```bash
npm run story -- inspect "夜读改稿/edited.pptx" --baseline "夜读改稿/before.pptx" --scenes "夜读改稿/scenes" --output "交付"
npm run story -- animate "夜读改稿/edited.pptx" --baseline "夜读改稿/before.pptx" --scenes "夜读改稿/scenes" --refresh --mode video --mobile --output "交付"
```

Inspection works locally without an Office suite, FFmpeg or a model. It compares visible title and text excerpts against the previous static deck. Table values come from the matching scene library. Creating the slideshow requires GenOffice, FFmpeg and ffprobe. `edited.pptx` is an intermediate file with old graphics. For further edits, use a copy of `static.pptx` with `updated-scenes`. Present `story.pptx`.

## Revise the reading room proposal

```bash
npm run story -- make examples/night/night.docx --offline --theme warm --art-dir examples/night/illustrations --static-only
npm run story -- refresh "edited.pptx" --scenes "out/your-run/scenes" --output "out"
```

Between the two commands, save a copy of the returned static deck, change 12 to 14 in the second data row of slide 3 and close the editor. Substitute the actual paths. Check the new `refreshed.pptx`, the change log and the captions. Use the new scenes folder for playback. Headers, units, row order and geometry must stay fixed. The original copy remains untouched.

Use `--strict` with `check`, `compare` or `make --review` to require all source references, complete tables and recognized numbered procedures. It also checks a limited set of numeric claims against named rows. Verify paraphrases, outside sources and conclusions separately.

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
