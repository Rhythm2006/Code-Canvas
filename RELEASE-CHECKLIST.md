# Code Canvas release checklist

The current review branch is [feature/phase-9-1-performance](https://github.com/Rhythm2006/Code-Canvas/tree/feature/phase-9-1-performance). Keep the beta private until review and approval. The target date for a public beta is 29 December 2026. The stable download remains on 1.0.0.

## Phase 9.1 · Large projects and desktop performance

### 26 December review build

[Desktop run for e7ce410](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51931127570) · [Windows x64](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51931127570/artifacts/17905183077) · [Mac Apple silicon](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51931127570/artifacts/17905383351)

The time-limited GitHub Actions archives include checksums and may require sign-in. Both builds passed 90 unit tests and installed-app smoke checks. The separate Electron benchmark completed 100 search, focus, restore and clear cycles with the expected neighbors, preserved pointer behavior and expanded to 12,001 files. Both platforms verified the connection picker limit, case-insensitive filtering and exclusion of the selected file.

| Hosted runner | 1,000 cold ms | 10,001 cold ms | 11 edits median / max ms | Search median / p95 ms | Zoom / loop FPS | Gaps over 100 ms | Start / peak / end MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Windows x64 | 336 | 2,699 | 156 / 190 | 360 / 368 | 64 / 64 | 0 | 696 / 851 / 725 |
| Mac Apple silicon | 178 | 2,463 | 75 / 129 | 417 / 1,018 | 60 / 38 | 242 | 865 / 1,029 / 1,026 |

**Open on Mac.** The interaction loop missed the 45 FPS floor. Of 242 long frame gaps, 123 followed selection, 108 followed clearing, nine followed Focus and two followed returning to the full map. The working set at cycles 80, 90 and 100 measured 937, 951 and 1,026 MiB. Profile rendering and memory on Apple silicon before claiming consistent performance. The previous two Mac runs averaged 44 and 29 FPS. Runner variation prevents attributing the timing difference to one change.

### Selection performance

The [23 December build](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51336541108) passed both installed-app checks. On Mac, 103 long frame gaps followed selection, 68 followed clearing, three followed Focus and none followed returning to the full map. These categories describe the last interaction observed before a gap. They do not establish its cause.

[03827f4](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51929990211) keeps the map width stable between selections in wide workspaces. Clearing a selection replaces the inspector with a short list of recently viewed paths. The desktop benchmark checks the list order, reopening a file, hiding the list at 820 px, preserving map width at 940 px and reclaiming that space when the list closes. Both platforms passed. The Mac interaction loop still recorded 350 long gaps, including 154 after selection and 165 after clearing.

[e7ce410](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51931127570) skips identical camera transforms and bounds the list of connection targets to 100 while still counting every eligible match. A local diagnostic repeated 12 cycles with 10,001 files in a 1,360 × 810 headless Electron window. A mutation observer on the SVG world counted 47 same-value transform writes before the change and zero afterward. Both runs recorded 25 changes to the transform. The local check measures redundant work. Use the hosted results above for platform comparisons.

### Review criteria

Use this list for the release decision. The [Phase 9 review](docs/phase-9-readiness.md) records the previous baseline. A passing build checks correctness. It does not approve performance or distribution.

- [x] Raise the 1,000-file ceiling with explicit limits. All six previously capped projects now list more than 1,000 files.
- [x] Verify cold and repeat scans of a real checkout with more than 10,000 files, preserving links, symbols and dependency counts across scans.
- [x] Bound the visible map, keep global search and impact analysis, and check off-page links, pins, clipping and a 10,001-file cycle.
- [x] Identify partial scans in the graph and AI context. Separate the number of paths from the number of files checked for links.
- [x] Run 90 unit tests and smoke-test the installed Windows x64 and Apple silicon apps on hosted runners.
- [x] Complete 100 consecutive search, focus and clear cycles on each platform with exact neighbor checks and no recorded page errors or crashes.
- [x] Meet cold scanner targets of under 3 seconds at 1,000 files and under 15 seconds at 10,001 files on the synthetic fixtures.
- [x] Verify under-200 ms comment edits at 10,001 files. All 11 samples per platform passed at `e7ce410`. Each scan checked metadata, parsed one file and reused the layout. Changes to imports, configuration or paths can require more work.
- [x] Verify expansion to 12,001 files in Electron and cross-page focus on the newly indexed file on both platforms.
- [ ] Verify responsive pan, zoom and selection on representative hardware. Aim for 45–60 frames/s and inspect stalls individually.
- [x] Verify a progressive scan through 50,001 files, including an import across the discovery boundary.
- [x] Exercise a real tree with over 50,000 paths in Electron and check analysis limits on large projects. See [real desktop sessions](#real-desktop-sessions) and the VS Code audit below.
- [ ] Check long-term memory stability on real projects, including repeated refreshes, project switches and large AI context selections.

### Real desktop sessions

**Latest result.** On 26 December, `e7ce410` completed 20 rounds in 394 seconds with 39 switches, 40 refreshes and 40 local 12-file previews. Both projects retained their counts across all refreshes. No selection carried over to another project. The largest working set sample was 1,429 MiB. After Vite refreshes the working set measured 866 MiB in round 1, 1,126 MiB in round 10 and 1,183 MiB in round 20. The last five Vite samples ranged from 1,173 to 1,280 MiB. Longer sessions and native memory profiles remain open.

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

The [50,001-file test](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51334483748) on hosted Linux created a synthetic chain of small TypeScript imports. The first file referred to the last file. The link stayed unresolved until the last scan. The summary then identified one cycle containing every file. Each expansion reused all previously parsed files.

| Paths | New parses | Cache hits | Links | Unresolved | Step time in ms | Process RSS in MiB |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 12000 | 12000 | 0 | 11999 | 1 | 2454 | 159 |
| 24000 | 12000 | 12000 | 23999 | 1 | 2402 | 261 |
| 36000 | 12000 | 24000 | 35999 | 1 | 2806 | 335 |
| 48000 | 12000 | 36000 | 47999 | 1 | 3193 | 387 |
| 50001 | 2001 | 48000 | 50001 | 0 | 1288 | 481 |

The five steps took 12,143 ms in total, excluding fixture creation and rendering. Memory was sampled after each step. This fixture has no exported symbols. Large files and richer code can hit other limits earlier. Users can expand discovery to 60,000 files in five steps. The worker retains the byte, symbol and reference budgets at each step. No 50,000-file desktop frame rate has been established.

### Real repository checks

[Latest audit](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51334483748) repeated the seven pinned checkouts on 23 December at `a3ad3f9`. The scanner did not change in `88b0f30`. The table below shows that run. The [first audit](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50596847375) and [repeat audit after extending import analysis](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50597199583) used the same seven revisions. The [workflow](.github/workflows/large-projects.yml) pins each checkout. No dependencies or scripts from those projects ran. On each checkout the audit enabled feature analysis, repeated the scan, compared links and symbols and checked the system map's file and dependency counts.

| Project | Listed | Checked for links | Links only¹ | Exact / eligible | Skipped | Parse issues | Cold / repeat ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| date-fns | 2019 | 1912 | 0 | 4851 / 4851 | 0 | 0 | 2284 / 153 |
| kit | 3166 | 1790 | 0 | 935 / 935 | 0 | 0 | 1726 / 175 |
| lit | 1726 | 1294 | 0 | 1064 / 1064 | 1 | 0 | 1688 / 95 |
| react-router | 1233 | 1107 | 0 | 1531 / 1531 | 0 | 0 | 1946 / 59 |
| vite | 2711 | 2065 | 0 | 1884 / 1887 | 0 | 2 | 1796 / 132 |
| vitest | 3208 | 2890 | 0 | 2699 / 2701 | 0 | 3 | 3302 / 180 |
| vscode | 10523 | 9275 | 6914 | 90356 / 90356 | 447 | 1 | 18879 / 942 |

¹ A subset of files checked for links. These files have no symbol or feature records. The listed count also includes files such as configuration data that do not receive link analysis. Skips include size, budget and read failures.

On VS Code, eligible matches rose from 12,144 to 90,356. The latest cold scan took 18,879 ms and the repeat scan took 942 ms. The [previous audit](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50599729642) took 11,455 ms cold and 599 ms on repeat. The variation crosses the 15-second goal. The 24 MiB detail budget remains in place. A separate allowance of up to 128 MiB for JavaScript and TypeScript preserves import locations. **VS Code still has a partial map.** The comparator reports 2,914 unresolved relative references there, outside the denominator. These are scanner measurements on hosted Linux, excluding the desktop UI.

The check covers literal relative JavaScript and TypeScript imports, re-exports and direct require calls with resolvable implementation files in the index. It excludes declarations, external packages, aliases and dynamic imports. Across the other six projects, 12,964 of 12,969 eligible locations matched. Two Vite locations were missing. One Vite and two Vitest locations pointed to a JavaScript file where TypeScript chose a TypeScript sibling. Investigate runtime intent before changing the resolver. Matching the included locations does not establish architectural or AI accuracy.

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

The zoom probe uses 60 wheel steps on the 10,001-file fixture. The latest probe reads the on-screen matrix, including the temporary layer transform. Earlier probes read the SVG transform directly. Frame rate is based on animation callbacks. Hosted runners vary, and the measurements do not represent every device.

**At 794284d.** Mac zoom reached 60 FPS, but the complete Mac interaction loop averaged 44 FPS and recorded 152 frame gaps over 100 ms. Windows refresh times varied from 141 to 256 ms across three runs. The single-edit fixture appends a comment without moving imports. Import, configuration and file-tree changes can need full resolution.

The 794284d Mac working set peaked at 1,015 MiB and ended at 1,014 MiB. Windows peaked at 907 MiB and ended at 812 MiB. The Mac samples at cycles 80, 90 and 100 were 1,011, 1,014 and 1,014 MiB. Longer sessions on real projects still need testing.

The working set sums Electron processes and may count shared pages more than once. The peak is the largest sample taken after a cycle. The app does not force garbage collection. A flat late sample cannot rule out a leak. Runner load, hardware and graphics acceleration can vary between jobs.

The installed-app smoke test and the stress run are separate. The stress run uses the compiled app with the repository's Electron executable. Timings are recorded separately from correctness checks in CI. An [intermediate build](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50597199547) failed to compile the AI context warning. The missing JSX brace was corrected in 5989766.

### Reproduce

1. Run `npm ci` and `npm test`. Run `node scripts/benchmark-graph.mjs` for cold and single-edit scanner results. On the 10,001-file fixture, the script times 11 separate comment edits and checks that each reparses just one file while preserving the layout.
2. Run `npm run build` and `npm run benchmark:desktop`. The benchmark opens a disposable profile, verifies page navigation, searches for a file on another page, checks six exact neighbors plus the selected node, checks visible edge indices and returns to Files. It samples memory without forcing collection.
3. Run `node scripts/benchmark-progressive.mjs` to exercise all five scan steps and the final 50,001-file cycle.
4. Run `npm run benchmark:readiness -- <folder> ...` on local checkouts or use the pinned large project workflow. Record misses, differing targets and unsupported inputs alongside match counts.
5. After building, run `npm run benchmark:session -- /path/to/linux-6.12 /path/to/vite 20` on trusted local copies. Use `npm run benchmark:session -- /path/to/TypeScript /path/to/vite 1 40000` to repeat the parser check. Both projects need at least 12 eligible context files. The benchmark uses a temporary app profile and logs samples as JSON. It never submits a prompt.

## Remaining review sequence

- [ ] **9.2 · Accuracy.** Investigate the five Vite and Vitest differences, entry suggestions in Kit and Lit, misleading architecture groupings and ambiguous AI questions. Verify evidence and explicit uncertainty on unfamiliar code.
- [ ] **9.3 · Stability and usability.** Test first-time navigation, recovery after forced termination, failed saves, long sessions and stable-to-beta upgrades using backed-up data.
- [ ] **9.4 · Final QA.** Expand the independent sample to 50 projects. Count repeat scans once. Check installer identity, clean browser downloads on both platforms, checksums, upgrades and regression results on the chosen candidate.
- [ ] **10 · Launch materials.** Document each feature with a reproducible use case, include a student walkthrough and record the demo after validating the workflows.
- [ ] **11 · Public beta.** Review the exact installers, the Windows publisher warning and the macOS notarization warning. Obtain approval before distributing downloads or changing the public site.
