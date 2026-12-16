# Code Canvas roadmap

**Next release goal** · Pick a file, understand why another file depends on it, jump to the exact source line, and return to the same place in the graph.

This is a proposal for the Windows and Apple silicon feature branch. [PLAN.md](PLAN.md) records the original editor plan. The audit below covers [b04bd8a](https://github.com/Rhythm2006/Code-Canvas/tree/b04bd8ad1e4954e94ab0f29faee5b8d3c6be18cf). The package still reports 1.0.0. Version numbers below describe planned milestones.

## Phase 4 implementation

[AI context](README.md#prepare-ai-context-from-a-selection) builds a cited brief from a selection of graph files. The offline workflow includes clipboard and Markdown export. A separate opt-in Ollama request sends the preview after confirmation.

[Context tests](test/context.test.mjs) cover selection boundaries, sensitive inputs, citations, model checks and the loopback HTTP client. The desktop test checks the reviewed export, source navigation and stale-file handling. Automated tests use simulated responses and do not evaluate model accuracy.

## Phase 3 implementation

[Planning](README.md#plan-a-change-with-tasks) adds a local task board, prerequisite map, progress summary and task status in the file graph. [Planning tests](test/tasks.test.mjs) cover dependency rules, path changes, suggestions and the separation of planning from source analysis. The desktop test edits a linked task, follows it back to a file and checks persistence across views.

## Phase 2 implementation

The [Phase 2 walkthrough](README.md#find-your-way-around-a-project) covers the project overview, architecture groups, saved layouts, import evidence, Markdown links and drawing attachments. Boards use an independent SVG surface with movable cards and connections derived from the local scan. Draw overlays keep their original format.

[Workspace tests](test/workspace.test.mjs) cover portability, stale writes, recovery, grouping, cycle detection and board geometry. The [desktop workflow](scripts/desktop-smoke.cjs) checks navigation and saved state against a temporary project.

## Phase 1 implementation

M0 through M5 are implemented on `feature/windows-project-graph`. See [the graph walkthrough](README.md#trace-a-change-before-editing) and the [packaged desktop checks](scripts/desktop-smoke.cjs). The audit below records the starting point. A public release still needs the release checks and a version decision.

### Local scan measurements

Median of three runs on the same Linux x64 machine with Node 24.22.3. Each run used [the same benchmark](scripts/benchmark-graph.mjs) with a fresh in-memory cache and a chain of TypeScript files. The edit adds a comment to one file and leaves connections unchanged. Times include directory scanning, analysis, resolution and layout. Worker startup, IPC and rendering are outside this measurement.

| Files | Scan | Baseline 858d600 | Phase 1 | Files parsed before → after |
|---|---|---:|---:|---:|
| 100 | Cold | 181 ms | 181 ms | 100 → 100 |
| 100 | One edit | 131 ms | 10 ms | 100 → 1 |
| 1,000 | Cold | 1,505 ms | 1,366 ms | 1,000 → 1,000 |
| 1,000 | One edit | 1,195 ms | 71 ms | 1,000 → 1 |

Run `node scripts/benchmark-graph.mjs` to repeat. The baseline parsed every fixture file on each pass. Cold timings varied substantially. Changes to the automatic connections or file set can still require a full layout. Manual links update the current view without a scan. A fresh layout incorporates them. The cache checks file metadata and only lasts while the project's worker is alive. Navigation also verifies the source content against its saved hash.

## Starting point

Code, Draw and Graph share one project. Graph reads saved files in a worker, lays them out with D3, and already supports search, one-hop focus, backlinks, manual connections, pinned positions and PNG export. The editor can open a file from the inspector. See [the current graph](docs/project-graph.png).

## Technical debt audit

These findings come from source review. The data-loss scenarios need reproduction with disposable projects.

| Priority | Finding and effect | First action and proof |
|---|---|---|
| P0 · protect work | [App.jsx](src/renderer/src/App.jsx#L126) clears tabs and pending sketch saves during a project switch. [Main](src/main/index.js#L275) changes the root before the previous project can finish saving. | Separate folder selection from activation. Offer Save, Discard and Cancel for dirty tabs. Flush pending drawings against the old root before switching. Test both Open Folder and Recent, including a failed write. |
| P1 · explain links | [graph.mjs](src/main/graph.mjs#L45) parses JS/TS but passes on only a reference and kind. Deduplication by file pair and kind loses individual locations. | Keep every occurrence under one visible edge. Two imports from the same file should expose two clickable lines. |
| P1 · preserve context | [ProjectGraph.jsx](src/renderer/src/components/ProjectGraph.jsx#L58) resets the camera on scans and selection. [App.jsx](src/renderer/src/App.jsx#L899) unmounts Graph in Code mode. | Retain project-scoped view state above the graph. Verify that returning from the editor preserves zoom, focus and selection. |
| P1 · avoid redundant work | [Graph edits](src/renderer/src/components/ProjectGraph.jsx#L122) trigger full refreshes except for moves. [buildGraph](src/main/graph.mjs#L136) reads sources and runs 120 layout ticks together. | Separate source analysis, manual edits and layout. Count reads and parses. Adding a manual edge should parse zero files. |
| P1 · keep project knowledge portable | [graph-store.mjs](src/main/graph-store.mjs#L11) uses relative paths. [Drawing storage](src/renderer/src/App.jsx#L88) uses absolute file keys and silently catches write errors. | Surface failed saves. Test a copied folder on both platforms. Defer drawing format changes until migration has backup and rollback tests. |
| P2 · communicate uncertainty | [Resolution](src/main/graph.mjs#L73) handles relative JS/TS paths and selected patterns in other languages. A missing edge can mean an unsupported reference, an ambiguous match or a scan limit. | Report the reason when known. Label impact results as partial when analysis is incomplete. Never invent a target. |

## v1.2 scope and acceptance scenario

Start with JavaScript and TypeScript, including JSX and TSX. Preserve existing file links for other languages. Keep the existing Babel parser, D3 layout, SVG renderer, Monaco editor and Electron worker. No AI account, paid service or new database is required.

Use a small fixture where `checkout.ts` imports `total` from `index.ts`, which re-exports it from `prices.ts`. A Markdown note links to `prices.ts`. A second pair of modules imports each other.

1. Select the connection between checkout and index. The inspector shows its direction, kind, imported name, path, line number and source excerpt.
2. Activate the occurrence with the mouse or keyboard. Monaco opens the import and selects its range. Return to Graph without losing the current view.
3. Expand prices to reveal top-level named functions, classes and exported values. Open the declaration of total. Collapse it without disturbing pinned files.
4. Ask which files may be affected by changing prices. Show index one hop away and checkout two hops away, with the path explaining each result. Keep the note under backlinks. Exclude notes and manual links from code impact.
5. Select either member of the cycle. Highlight both files and show the path back to the start. Traversal must terminate.

**Boundaries.** Impact means reachability through static file dependencies. It cannot establish execution order or prove a function is called. Defer function call graphs, runtime tracing, automatic refactoring and additional language parsers. Keep the existing 1,000-file and 6,000-automatic-edge caps while measuring performance.

## Shared project model

The worker produces a snapshot of the project. The UI combines it with user-authored data. Each view reads the same identities and relationships.

| Entity | Identity and required information | Ownership |
|---|---|---|
| Project | Local root and increasing scan revision. Scope every request and result to both. | Session |
| File | Project-relative path with forward slashes and original spelling, language, content fingerprint | Derived |
| Symbol | File ID, declaration kind, qualified name and duplicate ordinal. Store declaration range separately. | Derived |
| Note | Markdown file ID and heading anchor when present. Reuse the file node. | User text, derived links |
| Task | Persistent UUID, title, description, status, priority, linked paths and prerequisite IDs | User |
| Drawing | Existing Draw scene or native board attached to a project, file or declaration. | User |
| Relationship | Directed source, target, kind, origin and list of supporting occurrences | Derived or user |
| View | Selected ID, expanded IDs, filters, focus depth, pan and zoom. Pinned coordinates remain separate. | Session and existing graph file |

- **Direction.** Consumer → dependency for imports, re-exports and requires. File → symbol for declarations. Note → subject for references. Task → prerequisite for blockers. Compute backlinks from these edges.
- **Evidence.** Each source occurrence records file ID, revision, range and optional names. Use one-based lines and UTF-16 columns with exclusive end positions to match Monaco. Convert Babel's zero-based columns once. Read excerpts on demand. Distinguish parsed, pattern-matched and manual links.
- **Stale data.** Reject late results from another project or revision. If the open buffer differs from the scanned file, show that the graph reflects the saved copy. Offer save and refresh before jumping. Never overwrite edits to satisfy navigation.
- **Identity changes.** Remap paths on Explorer renames. If a symbol is removed or an external rename is uncertain, preserve user links as unresolved and offer relinking. Never silently attach them to a similarly named symbol.
- **Storage.** Keep `.sketch/graph.json` version 1 and `.sketch/drawings.json` compatible throughout v1.2. Scanning alone must write nothing. Keep the derived index in memory. Consider SQLite only if profiling shows a need. Future tasks and notes should remain readable without Code Canvas.

## Build order

Each row can ship as an independent change with its own tests. Start with M0, then use M1 as the foundation for M2–M4.

| Step | Deliverable | Exit test |
|---|---|---|
| M0 · project safety | Guard project changes and surface save failures. | Edit a file and draw, then immediately switch projects. Verify Save, Discard, Cancel and failed writes. No scene leaks into the next project. |
| M1 · evidence | Separate extraction, resolution and layout. Preserve current file IDs and add occurrence lists. | Extend [graph tests](test/graph.test.mjs) with duplicate imports, aliases, re-exports, comments, Unicode and malformed files. Compare old and new file edges. |
| M2 · navigation | Selectable edges, keyboard-accessible inspector, exact-line navigation and return to graph. | Extend [desktop smoke tests](scripts/desktop-smoke.cjs) to assert Monaco selection and restored camera. Verify dirty tabs survive. |
| M3 · symbols | Expand one file on demand and navigate to declarations. | Test a class, function, exported constant and duplicate names in different folders. Collapse restores the original file graph. |
| M4 · impact | Reverse dependency traversal with depth controls, shortest paths and cycle detection. | Test a diamond, a cycle, an isolated file and a manual link. Each affected file appears once. |
| M5 · responsiveness and release | Reuse unchanged analysis, invalidate resolution on file additions and renames, retain existing pins. | Measure cold scan and single-save refresh on 100- and 1,000-file fixtures. Record timings and parse counts. Compare with the baseline on the same machine. |

**Release gate** · Run `npm test`, `npm run build` and `npm run test:desktop`. Require both [native build jobs](.github/workflows/desktop.yml) to pass. Check the app copied from the Mac DMG and the Windows packaged executable. Manually verify keyboard navigation, drawing persistence, PNG export and the complete checkout scenario. Record any limitations before tagging a release.

## After v1.2

| Milestone | First usable outcome | Proof |
|---|---|---|
| v1.3 · Knowledge (Phase 2 branch) | Attach a Markdown note and sketch to a declaration. | Move the project to another computer and follow the backlink. |
| v1.4 · Planning (Phase 3 branch) | Link a task to files, notes and blockers. | Change status on a board and see the same status in Graph. |
| v1.5 · Optional AI (Phase 4 branch) | Preview and copy context from selected nodes with source citations. Add local Ollama support after export works. | Exclude secrets and unselected files by default. Verify offline use and require explicit approval before external sharing. |
| v1.6 · Execution | Trace one JavaScript example, then evaluate Python support. | Compare displayed call order with recorded runtime events. |
| v1.7 · Project memory | Resume a feature with recent commits, notes and open tasks. | Reopen a project offline and trace each summary item to its source. |

Reassess scope after each milestone. The first product test is whether a developer unfamiliar with the checkout fixture can locate the pricing logic and explain both dependencies without reading every file.
