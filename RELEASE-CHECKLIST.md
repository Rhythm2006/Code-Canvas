# Code Canvas release checklist

The current review branch is [feature/phase-9-1-performance](https://github.com/Rhythm2006/Code-Canvas/tree/feature/phase-9-1-performance). Keep the beta private until review and approval. The target date for a public beta is 29 December 2026. The stable download remains on 1.0.0.

## Phase 9.1 · Large projects and desktop performance

Use this list for the release decision. The [Phase 9 review](docs/phase-9-readiness.md) records the previous baseline. A passing build checks correctness. It does not approve performance or distribution.

- [x] Raise the 1,000-file ceiling with explicit limits. All six previously capped projects now list more than 1,000 files.
- [x] Verify cold and repeat scans of a real checkout with more than 10,000 files, preserving links, symbols and dependency counts across scans.
- [x] Bound the visible map, keep global search and impact analysis, and check off-page links, pins, clipping and a 10,001-file cycle.
- [x] Identify partial scans in the graph and AI context. Separate the number of paths from the number of files checked for links.
- [x] Run 86 unit tests and smoke-test the installed Windows x64 and Apple silicon apps on hosted runners.
- [x] Complete 100 consecutive search, focus and clear cycles on each platform with exact neighbor checks and no recorded page errors or crashes.
- [x] Meet cold scanner targets of under 3 seconds at 1,000 files and under 15 seconds at 10,001 files on the synthetic fixtures.
- [ ] Meet the under-200 ms single-edit target at 10,001 files on both platforms. Windows took 402 ms and Mac took 169 ms. Each parsed one file and reused the layout.
- [ ] Verify responsive pan, zoom and selection on representative hardware. Aim for 45–60 frames/s and inspect stalls individually.
- [ ] Test a progressive path through a 50,000-file repository. Current file and directory budgets still apply.
- [ ] Check long-term memory stability on real projects, including repeated refreshes, project switches and large AI context selections.

### Real repository checks

[First audit](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50596847375) and [repeat audit after extending import analysis](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50597199583) used the same seven revisions. The [workflow](.github/workflows/large-projects.yml) pins each checkout. No dependencies or scripts from those projects ran. On each checkout the audit enabled feature analysis, repeated the scan, compared links and symbols and checked the system map's file and dependency counts.

| Project | Listed | Checked for links | Links only¹ | Exact / eligible | Skipped | Parse issues | Cold / repeat ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| date-fns | 2019 | 1912 | 0 | 4851 / 4851 | 0 | 0 | 1437 / 101 |
| kit | 3166 | 1790 | 0 | 935 / 935 | 0 | 0 | 1190 / 105 |
| lit | 1726 | 1294 | 0 | 1064 / 1064 | 1 | 0 | 1163 / 53 |
| react-router | 1233 | 1107 | 0 | 1531 / 1531 | 0 | 0 | 1362 / 40 |
| vite | 2711 | 2065 | 0 | 1884 / 1887 | 0 | 2 | 1335 / 81 |
| vitest | 3208 | 2890 | 0 | 2699 / 2701 | 0 | 3 | 2205 / 104 |
| vscode | 10523 | 9275 | 6914 | 90356 / 90356 | 447 | 1 | 12361 / 648 |

¹ A subset of files checked for links. These files have no symbol or feature records. The listed count also includes files such as configuration data that do not receive link analysis. Skips include size, budget and read failures.

On VS Code, eligible matches rose from 12,144 to 90,356. Cold scan time rose from 5,328 to 12,361 ms. The repeat scan took 648 ms. The 24 MiB detail budget remains in place. A separate allowance of up to 128 MiB for JavaScript and TypeScript preserves import locations. **VS Code still has a partial map.** The comparator reports 2,914 unresolved relative references there, outside the denominator. These are scanner measurements on hosted Linux, excluding the desktop UI.

The check covers literal relative JavaScript and TypeScript imports, re-exports and direct require calls with resolvable implementation files in the index. It excludes declarations, external packages, aliases and dynamic imports. Across the other six projects, 12,964 of 12,969 eligible locations matched. Two Vite locations were missing. One Vite and two Vitest locations pointed to a JavaScript file where TypeScript chose a TypeScript sibling. Investigate runtime intent before changing the resolver. Matching the included locations does not establish architectural or AI accuracy.

### Desktop checks

The [first run](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50596684012) introduced paging. The [interim run](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50597345004) included the extended import budget and smaller Explorer batches. The [candidate run](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50597631194) also reused the dependency index and page geometry and disabled costly SVG transitions on dense pages. All three completed 100 cycles per platform. The candidate commit is `08b1fc0`.

The synthetic scanner fixture is a chain. The Electron fixture has 10,001 TypeScript files and 29,993 links. Graph opening measures the time from clicking Graph through switching to Files and settling. Search time includes entering a broad query, selecting an exact match and waiting for the camera to settle. Frame rate covers the entire interaction loop. It does not isolate pan or zoom.

| Hosted runner | 1,000 cold / edit ms | 10,001 cold / edit ms | Open ms | Search median / p95 ms | FPS | Frame gaps over 100 ms | Working set start / peak / end MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Windows · first | 451 / 48 | 3903 / 451 | 7817 | 707 / 786 | 33 | 291 | 871 / 1624 / 1426 |
| Mac · first | 162 / 10 | 1996 / 193 | 5173 | 1548 / 2078 | 14 | 1246 | 1008 / 1608 / 1567 |
| Windows · interim | 345 / 32 | 2710 / 319 | 4261 | 930 / 1058 | 42 | 357 | 673 / 1745 / 1427 |
| Mac · interim | 255 / 28 | 1632 / 90 | 2574 | 1123 / 1307 | 24 | 815 | 862 / 1229 / 1224 |
| Windows · candidate | 420 / 43 | 3654 / 402 | 6048 | 452 / 946 | 62 | 0 | 633 / 991 / 822 |
| Mac · candidate | 285 / 30 | 1686 / 169 | 3855 | 900 / 1053 | 23 | 1421 | 823 / 1075 / 995 |

**Open issues.** The Mac runner missed the frame-rate goal and recorded more long frame gaps than in the interim run. The Windows runner missed the one-edit target on the larger fixture. Both final working sets exceeded their initial readings. Samples at ten-cycle intervals during each candidate run ranged from 816 to 962 MiB on Windows and 968 to 1,057 MiB on Mac. Test on physical hardware before claiming stable memory or smooth navigation.

For the separate 1,000-file, ten-cycle candidate run, median search times were 452 ms on Windows and 564 ms on Mac. Peak working sets were 767 and 838 MiB respectively. The earlier Phase 9 baseline drew the full 1,000-node SVG. The new view pages the graph, so these results measure different rendering workloads.

The working set sums Electron processes and may count shared pages more than once. The peak is the largest sample taken after a cycle. The app does not force garbage collection. A flat late sample cannot rule out a leak. Runner load, hardware and graphics acceleration can vary between jobs.

The installed-app smoke test and the stress run are separate. The stress run uses the compiled app with the repository's Electron executable. Timings are recorded separately from correctness checks in CI. An [intermediate build](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50597199547) failed to compile the AI context warning. The missing JSX brace was corrected in 5989766.

### Reproduce

1. Run `npm ci` and `npm test`. Run `node scripts/benchmark-graph.mjs` for cold and one-edit scanner results.
2. Run `npm run build` and `npm run benchmark:desktop`. The benchmark opens a disposable profile, verifies page navigation, searches for a file on another page, checks six exact neighbors plus the selected node, checks visible edge indices and returns to Files. It samples memory without forcing collection.
3. Run `npm run benchmark:readiness -- <folder> ...` on local checkouts or use the pinned large project workflow. Record misses, differing targets and unsupported inputs alongside match counts.

## Remaining review sequence

- [ ] **9.2 · Accuracy.** Investigate the five Vite and Vitest differences, entry suggestions in Kit and Lit, misleading architecture groupings and ambiguous AI questions. Verify evidence and explicit uncertainty on unfamiliar code.
- [ ] **9.3 · Stability and usability.** Test first-time navigation, recovery after forced termination, failed saves, long sessions and stable-to-beta upgrades using backed-up data.
- [ ] **9.4 · Final QA.** Expand the independent sample to 50 projects. Count repeat scans once. Check installer identity, clean browser downloads on both platforms, checksums, upgrades and regression results on the chosen candidate.
- [ ] **10 · Launch materials.** Document each feature with a reproducible use case, include a student walkthrough and record the demo after validating the workflows.
- [ ] **11 · Public beta.** Review the exact installers, the Windows publisher warning and the macOS notarization warning. Obtain approval before distributing downloads or changing the public site.
