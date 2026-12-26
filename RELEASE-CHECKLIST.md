# Code Canvas release checklist

The current review branch is [feature/phase-10-launch-materials](https://github.com/Rhythm2006/Code-Canvas/tree/feature/phase-10-launch-materials). The branch and Actions run are public. Keep the release in draft until review and approval. The target date for a public beta is 29 December 2026. The stable download remains on 1.0.0.

## Phase 10 · Launch materials

[Student exercise and video](docs/launch/student-walkthrough.md) · [Feature guide](docs/launch/feature-guide.md) · [First-use observation sheet](docs/launch/first-use.md)

The demo uses the Beta 2 code in a headless Linux build. No installed application code changed. The [desktop walkthrough](qa/student-walkthrough.cjs) opens a temporary copy of CampusCafe. It checks the entry point, eight files and nine links, two call sites, three selected context files, the offline definition citation, the impact path and four saved tasks with prerequisites. Run `npm run build` followed by `node qa/student-walkthrough.cjs` with the project dependencies installed. The local unit suite passed 106 tests including the example.

The sample ZIP matches all eight source files. In a separate copy, changing the rate to 15% produced an $8.50 student receipt and a $10 guest receipt. The old student assertion failed as expected. Updating only the two student expectations restored all four checks. The 48-second H.264/AAC export was decoded, visually sampled and checked for audio.

**Still open.** Observe a first-time user without showing the demo first. Keep platform warnings visible in the distribution review. This branch does not publish a beta or change the website.

## Phase 9.4 · Final QA

[Beta 2 review and checksums](docs/phase-9-4-qa.md) · [Desktop builds](https://github.com/Rhythm2006/Code-Canvas/actions/runs/52008646802) · [50-project audit](https://github.com/Rhythm2006/Code-Canvas/actions/runs/52008646777) · [Fresh installs and upgrades](https://github.com/Rhythm2006/Code-Canvas/actions/runs/52009086578)

**1.1.0-beta.2** at `712cb85` is the current review candidate. The earlier Beta 1 draft and the stable release are unchanged. The review archives may require GitHub sign-in.

* Both installers passed the automated desktop and recovery checks. The downloaded files passed checksum verification, fresh installation and upgrade checks. Gatekeeper rejected the ad-hoc Mac build. Windows reported an unsigned installer.
* 50 projects reproduced their links and symbols. Six scans were partial. The resolver comparison matched 55,260 of 55,425 eligible references across 44 projects. Three starting suggestions improved. The 79 offline questions passed separately. The results do not establish an accuracy rate for architecture descriptions or model responses.
* Keep the five-minute human study open. Document the limitations of mixed-language workspaces, Flow fixtures and experimental imports before wider use. Review signing and obtain release approval separately.

## Phase 9.3 · Stability and usability

[Review build 2e0f387](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51972776800) · [Changes from Phase 9.2](https://github.com/Rhythm2006/Code-Canvas/compare/42b1966...2e0f387)

[Mac Apple silicon](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51972776800/artifacts/17920729286) · [Windows x64](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51972776800/artifacts/17920779163)

Both hosted platforms passed 102 unit tests, installed the packaged app and passed the desktop and recovery suites. The review archives include checksums and may require GitHub sign-in. The Windows publisher and macOS notarization warnings remain open.

### Save and recovery checks

| Situation | Observed result |
| --- | --- |
| First launch | The folder chooser could be cancelled and reopened. The project introduction opened the system map. The desktop suite also exercised feature search and change planning. |
| Disk failure | A simulated out-of-space error at the final rename left the previous file intact. Retrying succeeded. The desktop suite blocked a project switch when a file became a folder, then saved the retained edits after repair. |
| External changes | A conflicting source edit stopped the save. For drawings, the external version stayed in place and the new scene went to a separate conflict file. |
| Forced termination | The test stopped the Electron process after flushing a file and before renaming it. Restart restored both tabs, the last saved source, an existing drawing, a graph pin and a workspace group. Explorer opened the interrupted edit separately. Saving again worked. |
| Immediate quit and damaged profile | A tab switch followed by immediate quit restored the selected tab. After the test truncated the settings file, the previous valid session restored both tabs. |

The first Windows run stalled during the desktop checks and logged a locked temporary project folder. Playwright wraps the executable in a command shell on Windows. The original harness targeted the launcher, which could leave Electron running. The [superseded run](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51971903749) was cancelled. The revised test retrieves the Electron process ID from the isolated instance and waits for exit before restarting. This was a test-only change.

A separate Linux desktop check forced the settings replacement to fail, observed the Retry control, repaired the directory and confirmed the settings were written without a leftover temporary file.

The drawing test caught a conflict before the user made a stroke. Tool and focus changes could schedule a redundant save. The canvas now checks the element version. The repeat test verified both the old and new drawing in the conflict copy, and compared the external file byte for byte.

**Recovery limits.** A file interrupted before the temporary write finishes may be incomplete. Keystrokes that never reached a save are outside this test. Keep a backup. Atomic replacement needs a writable containing directory. Symbolic links and multiply linked files are refused to avoid silently breaking links. The first drawing save uses a filesystem hard link. Power loss, remote filesystem semantics, file ownership, extended attributes and custom ACL preservation were outside this test. See [recovery instructions](README.md#recovering-a-save).

### Upgrade and first use

On headless Linux, the test built [v1.0.0](https://github.com/Rhythm2006/Code-Canvas/tree/v1.0.0) against the available development dependencies, opened a disposable project, opened two tabs and drew a rectangle. It backed up the entry file, drawing file and settings before starting the beta on the same profile. Both tabs and the active file returned. The saved source and drawings were byte-identical before the beta made any edits. After the recovery checks the test restored the backed-up files. Phase 9.4 covers hosted upgrades with the actual installers.

For a separate scripted first-use check, a fresh profile opened [Preact](https://github.com/preactjs/preact/tree/de320a8d1ddda6a1b67713479366f9d66c236ff9). **Where should I start?** showed `src/index.js`. **How does a feature work?** located `createElement` and traced it to `createVNode`. AI context cited [line 32](https://github.com/preactjs/preact/blob/de320a8d1ddda6a1b67713479366f9d66c236ff9/src/create-element.js#L32), and Impact listed `src/index.js` as a consumer. The [five-minute human study](docs/phase-9-readiness.md#4-first-use) is still open. Automation verifies navigation and source evidence only.

### Extended session

A headless Linux run alternated between Vitest (3,208 files and 2,975 links) and Vite (2,711 files and 2,448 links) for 60 rounds over 795 seconds. All 119 switches and 120 refreshes passed. Each visit opened a 12-file AI context preview locally. File and link counts matched across all 240 samples. Selection survived refresh and cleared on project change. No prompts were sent.

The summed Electron working set peaked at 863 MiB and ended at 721 MiB. The benchmark reported medians of 733 MiB for the middle 20 Vite checkpoints and 731 MiB for the last 20. Shared memory can be counted more than once. A 13-minute check cannot rule out longer-term growth.

This run used a separate copy of the early 9.3 build so recompiling would leave its worker intact. It predates recovery labels and drawing event filtering. The review application passed three additional rounds on the same pair. The 60-round result is specific to Linux. The native review jobs ran installation and recovery checks without repeating the Phase 9.1 memory benchmark.

### Repeat the checks

1. Run `npm test`, `npm run build` and `npm run test:desktop`. The latter launches disposable instances and forcibly terminates one during a save. Never substitute a live user profile.
2. For the upgrade test, prepare a separate built tree of tag `v1.0.0`. From the beta tree run `node scripts/desktop-recovery.cjs --stable /path/to/built-v1-tree`. The harness checks the running version before using it.
3. For the session check run `npm run benchmark:session -- /path/to/vitest /path/to/vite 60 3000`. Keep the compiled output unchanged during the run. The [desktop workflow](.github/workflows/desktop.yml) lists the pinned fixture revisions.

## Phase 9.2 · Architecture and answer accuracy

[Review build 9f601bd](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51963820160) · [Changes from the previous checkpoint](https://github.com/Rhythm2006/Code-Canvas/compare/e3eb39e...9f601bd)

[Mac Apple silicon](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51963820160/artifacts/17917324059) · [Windows x64](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51963820160/artifacts/17917413813)

Both hosted runners passed unit tests and installed-app checks. The archives include checksums. GitHub may require sign-in. These checks install the app on hosted runners. Browser download warnings and upgrades still need separate review. The Phase 9.1 native memory and frame-rate runs were outside this workflow's scope.

### What changed

- SvelteKit now starts at `packages/kit/src/exports/index.js`, the public entry named by its manifest. Lit starts at `packages/lit/src/index.ts`. Lit's manifest points to an unindexed build output, so the interface labels the source file as a suggestion.
- The system map keeps sibling package folders distinct, even when their names share a prefix. A small package containing the suggested start remains visible. Alphabetical pages and **More areas** serve as navigation. Inspect an arrow to check the actual dependencies.
- For duplicate definitions and settings, **Source answer** shows possible matches with source lines. Add the project-relative file path to disambiguate. Until then the default evidence mode withholds model choices. Direct import questions now check the named endpoints and direction.

### Relative references

The full local scan covered [24 pinned checkouts](docs/phase-9-readiness.md#1-unfamiliar-projects), 19,248 files and 20,764 links. All repeated scans returned identical links and symbols with zero reparses. With support files shown, every indexed path and static dependency was accounted for. This checks coverage of the map. Judging whether each folder represents a meaningful subsystem still takes project knowledge.

| Project | Before | After | Finding |
| --- | ---: | ---: | --- |
| Vite | 1,884 / 1,887 | 1,886 / 1,887 | Fixed a literal `#` directory in a CommonJS path and a folder whose `main` names a sibling inside the project. |
| Vitest | 2,699 / 2,701 | 2,699 / 2,701 | Both tests import the existing `bundle.js` to check transpiled code. |
| All 24 | — | 17,160 / 17,164 | Three JavaScript versus TypeScript alternatives and one skipped file. |

The three alternatives count as differences. Vite explicitly imports `syntax-error.js` beside a `syntax-error.ts` fixture. Vitest imports `bundle.js` beside `bundle.ts` in two tests. The inspector flags the TypeScript sibling while retaining the named JavaScript path. The benchmark reports these cases under both `wrong` and its subset `explicitJs`. Tailwind CSS's `integrations/vite/virtual-modules.test.ts` contains a NUL byte and remains excluded by the binary-file check.

We compared the importer, statement line, column and target for resolvable relative JS/TS imports, re-exports and direct require calls. TypeScript returned 386 declaration targets and could not resolve 557 references. Both counts stay outside the denominator. This comparison excludes aliases, external packages and dynamic imports. Flask and Gin supplied no eligible references. The scanner reported five errors and three skipped files across the sample. These results cannot establish a general accuracy rate or prove runtime behavior.

### Verification

- Run `npm test`, then `npm run build` and `npm run test:desktop`. The 97 unit tests and the headless Linux desktop run passed, including the forward and reversed re-export questions.
- Run `node scripts/benchmark-accuracy.mjs <checkouts>` with the clean pinned `kit`, `lit`, `vite`, `vitest` and `preact` folders under one directory. All 21 questions passed, covering eight direct answers, three requests for clarification and ten unknowns. The checks verify file paths, line numbers, citations and availability of evidence for the model.
- On [Axios and Vue](docs/graph-benchmark.md), the architecture and feature checks passed and all 1,304 scoped references matched. The separate context suite found all 46 expected observations and abstained on all 12 unknowns. These 79 combined questions exercise offline answers. Free-form model output and real user comprehension remain unmeasured here.
- Run `node scripts/benchmark-readiness.mjs <folder> ...` to repeat the cross-project comparison. Use the full pinned sample to compare the totals. The earlier 1,000-file scans used a smaller index.
- The synthetic 50,001-file cycle passed all five stages of `node scripts/benchmark-progressive.mjs`. The final expansion resolved the last missing link and detected the complete cycle.

## Phase 9.1 · Large projects and desktop performance

### 26 December review candidate

[Desktop checks and memory runs for c6aec60](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51934416901) · [Windows x64](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51934416901/artifacts/17906986690) · [Mac Apple silicon](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51934416901/artifacts/17907017838) · [Repository audit](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51934416862)

Both hosted desktops passed 92 unit tests and the installed-app checks. Each completed 100 search, Focus, restore and clear cycles in the compiled app on a 10,001-file graph with 29,993 links. Neither recorded a page error or crash. The pan test checks the screen transform during a pointer drag, the zoom test checks 60 wheel steps and the loop measures the full sequence. FPS comes from animation callbacks on these runners.

| Runner | Cold scan 1,000 / 10,001 ms | Edit median / max ms | Search median / p95 ms | Pan / zoom / loop FPS | Gaps over 100 ms | Start / peak / end MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Windows x64 | 426 / 3,551 | 133 / 171 | 356 / 367 | 64 / 64 / 64 | 0 | 691 / 770 / 654 |
| Mac Apple silicon | 266 / 1,908 | 54 / 74 | 356 / 396 | 54 / 60 / 56 | 2 | 857 / 907 / 863 |

The two Mac gaps followed selection. Chromium's two longest animation frames were 201 and 131 ms in that phase. The frame profiler attributed 0 and 35 ms to rendering and no measured script time to either frame. This does not identify a cause for the rest of the delay. The Mac p95 frame gap was 32 ms, down from 66 ms at `e7ce410`. Windows measured 16 ms. The frame-rate target was met on both runners. Hardware, concurrent load and display settings can affect results.

The edit measurements time the scanner on a separate chain of imports. They cover a saved comment in one file at a time. Changes to module resolution, paths or configuration may require more work. The Linux audit below measures broader real-world coverage, including a partially analyzed VS Code checkout that took 17.7 seconds cold.

### Earlier 26 December review build

[Desktop run for e7ce410](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51931127570) · [Windows x64](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51931127570/artifacts/17905183077) · [Mac Apple silicon](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51931127570/artifacts/17905383351)

The time-limited GitHub Actions archives include checksums and may require sign-in. Both builds passed 90 unit tests and installed-app smoke checks. The separate Electron benchmark completed 100 search, focus, restore and clear cycles with the expected neighbors, preserved pointer behavior and expanded to 12,001 files. Both platforms verified the connection picker limit, case-insensitive filtering and exclusion of the selected file.

| Hosted runner | 1,000 cold ms | 10,001 cold ms | 11 edits median / max ms | Search median / p95 ms | Zoom / loop FPS | Gaps over 100 ms | Start / peak / end MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Windows x64 | 336 | 2,699 | 156 / 190 | 360 / 368 | 64 / 64 | 0 | 696 / 851 / 725 |
| Mac Apple silicon | 178 | 2,463 | 75 / 129 | 417 / 1,018 | 60 / 38 | 242 | 865 / 1,029 / 1,026 |

**At e7ce410.** The interaction loop missed the 45 FPS floor. Of 242 long frame gaps, 123 followed selection, 108 followed clearing, nine followed Focus and two followed returning to the full map. The working set at cycles 80, 90 and 100 measured 937, 951 and 1,026 MiB. The previous two Mac runs averaged 44 and 29 FPS. Runner variation prevents attributing the timing difference to one change.

### Selection performance

[9dc7d54](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51933665463) measured 54 FPS during panning, 60 during zoom and 56 across the full loop on Mac. Four gaps exceeded 100 ms, two after selection, one after Focus and one after restoring the page. Windows reached 64 FPS on all three measures and recorded zero such gaps. Only three of eleven Windows comment edits finished under 200 ms, with a median of 234 ms. All eleven Mac samples passed.

The following revision, `c6aec60`, reads metadata directly in the dedicated worker on warm scans. After each group of 256 files, it switches to parallel checks for the remaining paths if that group took over 4 ms. New paths and failed reads also cause a fallback. The scanner still compares file identity, size and nanosecond timestamps. A regression test changes a late import without changing file length, renames the target and switches to a different tree with matching paths.

[0eb357a](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51932788458) reused unchanged file markers, counted dependents without calculating paths until Impact opened and suspended macOS window blur on graphs over 160 files. Windows averaged 64 FPS with zero gaps above 100 ms. Mac averaged 46 FPS with 114 gaps, down from 242 at `e7ce410`. The scanner was unchanged. In this run the 11 comment edits had median / maximum times of 222 / 250 ms on Windows and 82 / 208 ms on Mac. Three Windows samples and ten Mac samples were below 200 ms. Runner variability matters even with unchanged scanner code.

On dense Files pages, `9dc7d54` draws ordinary connections in one SVG path. Individual hit targets and keyboard controls remain in place. Impact and arrow mode use individual strokes. The benchmark verifies the combined geometry against the actual hit targets and toggles arrows. A separate local check used 470 ordinary connections, one manual link and one type-only link. It compared paths before and after a drag, opened an import with a pointer and selected the manual link with Enter.

The [23 December build](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51336541108) passed both installed-app checks. On Mac, 103 long frame gaps followed selection, 68 followed clearing, three followed Focus and none followed returning to the full map. These categories describe the last interaction observed before a gap. They do not establish its cause.

[03827f4](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51929990211) keeps the map width stable between selections in wide workspaces. Clearing a selection replaces the inspector with a short list of recently viewed paths. The desktop benchmark checks the list order, reopening a file, hiding the list at 820 px, preserving map width at 940 px and reclaiming that space when the list closes. Both platforms passed. The Mac interaction loop still recorded 350 long gaps, including 154 after selection and 165 after clearing.

[e7ce410](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51931127570) skips identical camera transforms and bounds the list of connection targets to 100 while still counting every eligible match. A local diagnostic repeated 12 cycles with 10,001 files in a 1,360 × 810 headless Electron window. A mutation observer on the SVG world counted 47 same-value transform writes before the change and zero afterward. Both runs recorded 25 changes to the transform. The local check measures redundant work. Use the hosted results above for platform comparisons.

### Review criteria

Use this list for the release decision. The [Phase 9 review](docs/phase-9-readiness.md) records the previous baseline. A passing build checks correctness. It does not approve performance or distribution.

- [x] Raise the 1,000-file ceiling with explicit limits. All six previously capped projects now list more than 1,000 files.
- [x] Verify cold and repeat scans of a real checkout with more than 10,000 files, preserving links, symbols and dependency counts across scans.
- [x] Bound the visible map, keep global search and impact analysis, and check off-page links, pins, clipping and a 10,001-file cycle.
- [x] Identify partial scans in the graph and AI context. Separate the number of paths from the number of files checked for links.
- [x] Run 92 unit tests and smoke-test the installed Windows x64 and Apple silicon apps on hosted runners.
- [x] Complete 100 consecutive search, focus and clear cycles on each platform with exact neighbor checks and no recorded page errors or crashes.
- [x] Meet cold scanner targets of under 3 seconds at 1,000 files and under 15 seconds at 10,001 files on the synthetic fixtures.
- [x] Verify under-200 ms comment edits at 10,001 files. All 11 samples per platform passed at `c6aec60`. Each scan checked metadata, parsed one file and reused the layout. Changes to imports, configuration or paths can require more work.
- [x] Verify expansion to 12,001 files in Electron and cross-page focus on the newly indexed file on both platforms.
- [x] Verify pan, zoom and selection on hosted Windows x64 and Apple silicon. Both sustained at least 45 FPS on each measure. The two remaining Mac gaps are recorded above.
- [x] Verify a progressive scan through 50,001 files, including an import across the discovery boundary.
- [x] Exercise a real tree with over 50,000 paths in Electron and check analysis limits on large projects. See [real desktop sessions](#real-desktop-sessions) and the VS Code audit below.
- [x] Check memory across 45 rounds on each hosted desktop with real projects, repeated refreshes and 12-file AI context selections. Longer-duration monitoring remains part of 9.3.

### Real desktop sessions

**Checkpoint at c6aec60.** Both native jobs passed 45 rounds between Vitest (3,208 paths and 2,975 links) and Vite (2,711 paths and 2,446 links). Each platform completed 89 switches and 90 refreshes with 12-file previews. The selection survived refresh and reset on project change. The median working set after Vite refreshes fell from 541 to 504 MiB on Windows and from 984 to 970 MiB on Mac between rounds 16–30 and 31–45. Peak samples reached 724 and 1,061 MiB respectively. The runs lasted 501 and 496 seconds. These finite runs cannot exclude leaks in longer sessions.

A separate Linux 6.12 and Vite check completed at least 30 rounds on this revision before the requested pause. The first attempt was interrupted by a rebuild that removed its worker. Neither Linux attempt is counted as a completed 45-round run. For an optional repeat, keep the build directory unchanged throughout the test.


The 45-round [native test on 9dc7d54](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51933665463) exercised Vitest and Vite in the desktop app. Windows recorded a median summed working set of 766 MiB for the middle 15 Vite checkpoints and 675 MiB for the last 15. Mac recorded 1,017 and 1,038 MiB respectively. Peaks across both projects were 817 MiB and 1,093 MiB.

**Earlier run.** On 26 December, `e7ce410` completed 20 rounds in 394 seconds with 39 switches, 40 refreshes and 40 local 12-file previews. Both projects retained their counts across all refreshes. No selection carried over to another project. The largest working set sample was 1,429 MiB. After Vite refreshes the working set measured 866 MiB in round 1, 1,126 MiB in round 10 and 1,183 MiB in round 20. The last five Vite samples ranged from 1,173 to 1,280 MiB. Longer sessions and native memory profiles remain open.

The first session completed 13 rounds between Linux and [Vite](https://github.com/vitejs/vite/tree/e89f649086e1fe3b5a8fa73185bffafdae01ed41). In round 14, the test still saw the 48,000-file button after requesting that expansion. The test used to read the old map whenever Refresh appeared enabled. The app now marks the graph busy as soon as its scan parameters change. The test waits for a new completed scan revision and reports failures separately, including when a refresh leaves both counts unchanged.

On 26 December, `03827f4` finished all 15 rounds in 294 seconds in headless Electron on Linux. It switched projects 29 times and completed 30 refreshes. Each visit previewed 12 files locally. The selection survived a refresh and cleared on switching projects. The Linux map returned 60,000 paths and 910 links each time. Vite returned 2,711 paths and 2,446 links. No renderer errors or crashes were reported. The preview check sends no prompt and makes no claim about the quality of model answers.

| Summed working set after refresh in MiB | Round 1 | Round 5 | Round 10 | Round 15 |
| --- | ---: | ---: | ---: | ---: |
| Linux source tree | 978 | 1,185 | 1,324 | 1,263 |
| Vite | 766 | 1,035 | 1,226 | 1,259 |

The largest sample across all steps was 1,326 MiB. The last Vite sample was 493 MiB above the first. Some samples fell between rounds. The test passed its correctness checks, but five minutes of samples cannot establish long-term memory stability.

In a separate six-round diagnostic run, the debugger requested renderer garbage collection after each Vite refresh. The renderer JavaScript heap fell from 122–154 MiB to 26–27 MiB. Chromium reported 2,976 DOM nodes and 555 JavaScript event listeners at each checkpoint. The summed working set after collection ranged from 755 to 827 MiB. The app never requests collection in normal use. These measurements cover one renderer and cannot rule out growth in other processes or native allocations.

On 23 December, the compiled app opened the [Linux 6.12 source tree](https://cdn.kernel.org/pub/linux/kernel/v6.x/linux-6.12.tar.xz) in headless Electron on Linux with GPU acceleration disabled. Discovery reached 60,000 paths in five steps. The graph contained 910 links. A separate scanner check at that limit counted 1,352 files checked for links and 55,396 skips. Many files exceed the remaining analysis budget. C and C++ detection covers quoted local includes. **Use this run to assess navigation and memory. The map cannot describe the full kernel architecture.**

The [TypeScript compiler repository](https://github.com/microsoft/TypeScript/tree/fa381208a351c8293d38ea796aed80374e92b87a) exposed a stalled expansion at 24,000 paths. A malformed constructor in a test fixture caused the parser to throw an empty error. The scanner now reports the affected file as a parse issue, remembers it until the file changes and continues scanning. The partial graph reached 41,160 listed paths and 769 links. The 26 December run reproduced those counts on refresh, opened a 12-file preview and switched to Vite without carrying the selection over.

A separate recovery check used 330 generated TypeScript files in headless Electron. Reopening a recent file jumped to the correct page. Moving the root folder out of reach and requesting a refresh showed a scan error and kept the last map. After restoring the folder and renaming a file, a retry cleared the error, removed the stale path from recent files and updated the link count from 329 to 328.

### Progressive scanning

The [50,001-file test](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51934416862) on hosted Linux created a synthetic chain of small TypeScript imports. The first file referred to the last file. The link stayed unresolved until the last scan. The summary then identified one cycle containing every file. Each expansion reused all previously parsed files.

| Paths | New parses | Cache hits | Links | Unresolved | Step time in ms | Process RSS in MiB |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 12000 | 12000 | 0 | 11999 | 1 | 2265 | 160 |
| 24000 | 12000 | 12000 | 23999 | 1 | 2069 | 253 |
| 36000 | 12000 | 24000 | 35999 | 1 | 2218 | 334 |
| 48000 | 12000 | 36000 | 47999 | 1 | 2436 | 438 |
| 50001 | 2001 | 48000 | 50001 | 0 | 1168 | 439 |

The five steps took 10,156 ms in total, excluding fixture creation and rendering. Memory was sampled after each step. This fixture has no exported symbols. Large files and richer code can hit other limits earlier. Users can expand discovery to 60,000 files in five steps. The worker retains the byte, symbol and reference budgets at each step. No 50,000-file desktop frame rate has been established.

### Real repository checks

[Latest audit](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51934416862) repeated the seven pinned checkouts on 26 December at `c6aec60`. The table below shows that run. The [first audit](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50596847375) and [repeat audit after extending import analysis](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50597199583) used the same seven revisions. The [workflow](.github/workflows/large-projects.yml) pins each checkout. No dependencies or scripts from those projects ran. On each checkout the audit enabled feature analysis, repeated the scan, compared links and symbols and checked the system map's file and dependency counts.

| Project | Listed | Checked for links | Links only¹ | Exact / eligible | Skipped | Parse issues | Cold / repeat ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| date-fns | 2019 | 1912 | 0 | 4851 / 4851 | 0 | 0 | 2100 / 140 |
| kit | 3166 | 1790 | 0 | 935 / 935 | 0 | 0 | 1585 / 151 |
| lit | 1726 | 1294 | 0 | 1064 / 1064 | 1 | 0 | 1620 / 78 |
| react-router | 1233 | 1107 | 0 | 1531 / 1531 | 0 | 0 | 1824 / 61 |
| vite | 2711 | 2065 | 0 | 1884 / 1887 | 0 | 2 | 1734 / 119 |
| vitest | 3208 | 2890 | 0 | 2699 / 2701 | 0 | 3 | 3097 / 152 |
| vscode | 10523 | 9275 | 6914 | 90356 / 90356 | 447 | 1 | 17713 / 859 |

¹ A subset of files checked for links. These files have no symbol or feature records. The listed count also includes files such as configuration data that do not receive link analysis. Skips include size, budget and read failures.

On VS Code, eligible matches rose from 12,144 to 90,356. The latest cold scan took 17,713 ms and the repeat scan took 859 ms. An [earlier audit](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50599729642) took 11,455 ms cold and 599 ms on repeat. The variation crosses the 15-second goal. The 24 MiB detail budget remains in place. A separate allowance of up to 128 MiB for JavaScript and TypeScript preserves import locations. **VS Code still has a partial map.** The comparator reports 2,914 unresolved relative references there, outside the denominator. These are scanner measurements on hosted Linux, excluding the desktop UI.

The check covers literal relative JavaScript and TypeScript imports, re-exports and direct require calls with resolvable implementation files in the index. It excludes declarations, external packages, aliases and dynamic imports. Across the other six projects, 12,964 of 12,969 eligible locations matched. Two Vite locations were missing. One Vite and two Vitest locations pointed to a JavaScript file where TypeScript chose a TypeScript sibling. See the Phase 9.2 review above for the resolution of these five cases. Matching the included locations does not establish architectural or AI accuracy.

### Earlier desktop checks

The [first run](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50596684012) introduced paging. The [interim run](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50597345004) included the extended import budget and smaller Explorer batches. The [earlier candidate run](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50597631194) also reused the dependency index and page geometry and disabled costly SVG transitions on dense pages. All three completed 100 cycles per platform. The last candidate in this table is `794284d`.

The synthetic scanner fixture is a chain. The Electron fixture has 10,001 TypeScript files and 29,993 links. Graph opening measures the time from clicking Graph through switching to Files and settling. Search time includes entering a broad query, selecting an exact match and waiting for the camera to settle. Frame rate covers the entire interaction loop. It does not isolate pan or zoom.

| Hosted runner | 1,000 cold / edit ms | 10,001 cold / edit ms | Open ms | Search median / p95 ms | FPS | Frame gaps over 100 ms | Working set start / peak / end MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Windows · first | 451 / 48 | 3903 / 451 | 7817 | 707 / 786 | 33 | 291 | 871 / 1624 / 1426 |
| Mac · first | 162 / 10 | 1996 / 193 | 5173 | 1548 / 2078 | 14 | 1246 | 1008 / 1608 / 1567 |
| Windows · interim | 345 / 32 | 2710 / 319 | 4261 | 930 / 1058 | 42 | 357 | 673 / 1745 / 1427 |
| Mac · interim | 255 / 28 | 1632 / 90 | 2574 | 1123 / 1307 | 24 | 815 | 862 / 1229 / 1224 |
| Windows · 08b1fc0 | 420 / 43 | 3654 / 402 | 6048 | 452 / 946 | 62 | 0 | 633 / 991 / 822 |
| Mac · 08b1fc0 | 285 / 30 | 1686 / 169 | 3855 | 900 / 1053 | 23 | 1421 | 823 / 1075 / 995 |
| Windows · 957a569 | 331 / 32 | 2793 / 256 | 4169 | 313 / 922 | 62 | 0 | 732 / 1028 / 850 |
| Mac · 957a569 | 400 / 30 | 2662 / 201 | 4171 | 547 / 1128 | 17 | 760 | 946 / 1137 / 1125 |
| Windows · da43658 | 192 / 19 | 1449 / 141 | 2677 | 259 / 352 | 64 | 0 | 687 / 1033 / 841 |
| Mac · da43658 | 145 / 14 | 1532 / 95 | 2869 | 511 / 1060 | 19 | 712 | 957 / 1171 / 1143 |
| Windows · 794284d | 350 / 34 | 2854 / 249 | 4689 | 287 / 372 | 63 | 0 | 681 / 907 / 812 |
| Mac · 794284d | 171 / 12 | 2170 / 68 | 3429 | 360 / 913 | 44 | 152 | 858 / 1015 / 1014 |

### Earlier camera and memory results

The [body-edit and focus run](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50599545675) checked filesystem metadata on every refresh and reused verified import locations. The [progressive scan run](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50599729683) also checked the desktop expansion from 10,001 to 12,001 files. The [794284d candidate](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50600499101) used one compositor layer during dense camera motion and committed native SVG coordinates on settling. Both platforms passed checks for zoom reversal, pointer drag distance, the selected node's DOM identity on return from Focus, and a link from the last newly indexed file.

| Runner | Idle FPS | Zoom FPS | Full loop FPS | p95 frame gap in ms |
| --- | ---: | ---: | ---: | ---: |
| Windows · 957a569 | 64 | 54 | 62 | 16 |
| Mac · 957a569 | 49 | 7 | 17 | 167 |
| Windows · da43658 | 64 | 63 | 64 | 16 |
| Mac · da43658 | 46 | 7 | 19 | 134 |
| Windows · 794284d | 64 | 64 | 63 | 16 |
| Mac · 794284d | 57 | 60 | 44 | 36 |

The zoom probe uses 60 wheel steps on the 10,001-file fixture. The updated probe reads the on-screen matrix, including the temporary layer transform. Earlier probes read the SVG transform directly. Frame rate is based on animation callbacks. Hosted runners vary, and the measurements do not represent every device.

**At 794284d.** Mac zoom reached 60 FPS, but the complete Mac interaction loop averaged 44 FPS and recorded 152 frame gaps over 100 ms. Windows refresh times varied from 141 to 256 ms across three runs. The single-edit fixture appends a comment without moving imports. Import, configuration and file-tree changes can need full resolution.

The 794284d Mac working set peaked at 1,015 MiB and ended at 1,014 MiB. Windows peaked at 907 MiB and ended at 812 MiB. The Mac samples at cycles 80, 90 and 100 were 1,011, 1,014 and 1,014 MiB. Longer sessions on real projects still need testing.

The working set sums Electron processes and may count shared pages more than once. The peak is the largest sample taken after a cycle. The app does not force garbage collection. A flat late sample cannot rule out a leak. Runner load, hardware and graphics acceleration can vary between jobs.

The installed-app smoke test and the stress run are separate. The stress run uses the compiled app with the repository's Electron executable. Timings are recorded separately from correctness checks in CI. An [intermediate build](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50597199547) failed to compile the AI context warning. The missing JSX brace was corrected in 5989766.

### Reproduce

1. Run `npm ci` and `npm test`. Run `node scripts/benchmark-graph.mjs` for cold and single-edit scanner results. On the 10,001-file fixture, the script times 11 separate comment edits and checks that each reparses just one file while preserving the layout.
2. Run `npm run build` and `npm run benchmark:desktop`. The benchmark opens a disposable profile, verifies page navigation, searches for a file on another page, checks six exact neighbors plus the selected node, checks visible edge indices and returns to Files. It samples memory without forcing collection.
3. Run `node scripts/benchmark-progressive.mjs` to exercise all five scan steps and the final 50,001-file cycle.
4. Run `npm run benchmark:readiness -- <folder> ...` on local checkouts or use the pinned large project workflow. Record misses, differing targets and unsupported inputs alongside match counts.
5. After building, run `npm run benchmark:session -- /path/to/linux-6.12 /path/to/vite 45` on trusted local copies. Use `npm run benchmark:session -- /path/to/TypeScript /path/to/vite 1 40000` to repeat the parser check. Both projects need at least 12 eligible context files. The benchmark uses a temporary app profile and logs samples as JSON. It never submits a prompt.
6. To reproduce the native memory test, build the app and run `npm run benchmark:session -- /path/to/vitest /path/to/vite 45 3000`. The [desktop workflow](.github/workflows/desktop.yml) pins the two source revisions. The first project must have at least 3,000 listed paths. Heap samples use the debugger protocol without forcing garbage collection.

## Review sequence

- [x] **9.2 · Accuracy.** Reviewed the five Vite and Vitest differences, corrected Kit and Lit suggestions, separated package folders and verified ambiguous questions on unfamiliar code. See the limits above.
- [x] **9.3 · Stability and usability.** Automated first-use, recovery, failed-save, extended-session and backed-up profile upgrade checks passed. See the platform limits above. Human observation remains open. Hosted installer results are above.
- [x] **9.4 · Final QA.** Audited 50 distinct checkouts, verified download and installer identity, and exercised fresh installs, upgrades and regressions. See the [review record](docs/phase-9-4-qa.md) for exclusions and remaining warnings.
- [x] **10 · Launch materials.** Added a feature guide, runnable student exercise, first-use protocol and a recorded demo. The human session remains open.
- [ ] **11 · Public beta.** Review the exact installers, the Windows publisher warning and the macOS notarization warning. Obtain approval before distributing downloads or changing the public site.
