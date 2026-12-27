<img src="build/icon.png" width="104" alt="Code Canvas icon">

# Code Canvas

> Explore a codebase, follow a feature to its source and plan a change in one desktop editor.

Code Canvas is a learning and teaching tool that lives on your machine. The editor and the canvas share **one surface**: the drawing layer sits transparently above the code, so you can annotate a loop, trace variables, or diagram an algorithm right next to the line it belongs to — then export the whole thing as a single image.

Explore a folder in **Graph** to see which files depend on one another, follow backlinks, and add connections of your own. The desktop app targets Windows x64 and Apple silicon Macs.

The editor includes multi-file projects with a file tree, a genuine shell in the output panel that accepts program input, and a runner that compiles and executes **many languages** using the toolchains already installed on your computer.

**[Code Canvas 1.1.0 Beta 2](https://github.com/Rhythm2006/Code-Canvas/releases/tag/v1.1.0-beta.2)** is the latest public release. This is beta software. The Windows installer is unsigned and the Mac app is not notarized. Read the [installation and verification steps](#install) before opening it.

[Windows x64](https://github.com/Rhythm2006/Code-Canvas/releases/download/v1.1.0-beta.2/Code-Canvas-1.1.0-beta.2-x64-Setup.exe) · [Apple silicon Mac](https://github.com/Rhythm2006/Code-Canvas/releases/download/v1.1.0-beta.2/Code-Canvas-1.1.0-beta.2-arm64.dmg) · [SHA-256 checksums](https://github.com/Rhythm2006/Code-Canvas/releases/download/v1.1.0-beta.2/SHA256SUMS.txt)

[Watch the full walkthrough](docs/launch/full-walkthrough.md) · [Try the café project](docs/launch/student-walkthrough.md) · [See test results and known limits](docs/phase-9-4-qa.md)

```
┌───────────────────────────────────────────────────────────┐
│  Code Canvas     [ Code | Draw | Graph ]   Save   Run      │
├──────────────┬────────────────────────────────────────────┤
│  Explorer    │  main.py                              ●    │
│   ▸ src/     │                                            │
│   ▸ main.py  │  for i in range(5):    ╭───────────────╮   │
│   ✎ notes.py │      print("i =", i) ─▶│  runs 5 times │   │
│              │                        ╰───────────────╯   │
├──────────────┴────────────────────────────────────────────┤
│  Terminal                    ▶ Run types the command here  │
│  $ python3 main.py                                         │
│  i = 0                                                     │
│  i = 1  …                                                  │
└───────────────────────────────────────────────────────────┘
```

---

## Try the student walkthrough

Why does a $10 lunch cost a student $9? Follow the checkout function to the discount rule, open its source citation and decide what to test before changing the rate. The eight-file example runs with Node.js. Exploring its graph and checking citations need no AI service.

[Watch the 48-second demo](https://raw.githubusercontent.com/Rhythm2006/Code-Canvas/32c49da173fd2d9b986315933fde595cd0d88df6/docs/launch/the-nine-dollar-lunch.mp4) · [Download the example](https://raw.githubusercontent.com/Rhythm2006/Code-Canvas/32c49da173fd2d9b986315933fde595cd0d88df6/docs/launch/CampusCafe.zip) · [Follow the exercise](docs/launch/student-walkthrough.md) · [Find a feature by use case](docs/launch/feature-guide.md)

## Features

- **Draw on your code.** A transparent [Excalidraw](https://excalidraw.com/) canvas sits over the [Monaco](https://microsoft.github.io/monaco-editor/) editor. One key flips which layer receives input. No license key and no watermark — the drawing engine is MIT.
- **Multi-file projects.** A real file tree — create files and folders, rename, and delete to the Trash. Tabs, unsaved-change dots, and *Save all / Close all*.
- **[AI context](#prepare-ai-context-from-a-selection).** Preview a selection with source citations, copy it or ask a local Ollama model.
- **[Plan a change](#plan-a-change-from-a-goal).** Describe a change, inspect a focused map and turn the selected checks into linked tasks offline.
- **[Task planning](#plan-a-change-with-tasks).** Connect tasks to source files, notes and prerequisites. Follow blockers on a map and track progress in the file graph.
- **[Project overview and boards](#find-your-way-around-a-project).** Find entry points and cycles, save architecture views, and sketch around live code cards.
- **Project graph.** Explore dependencies, Markdown notes and manual links. Search, focus on one file, rearrange nodes, and export a PNG.
- **A real terminal.** The output panel is an [xterm.js](https://xtermjs.org/) terminal backed by your shell ([node-pty](https://github.com/microsoft/node-pty)). **Run** types your command into that shell, and you can type back to answer `input()` prompts — real stdin, not a mock.
- **Runs many languages** using toolchains already on your `PATH` — Python, Node/JavaScript, Ruby, PHP, Go, C, C++, Rust, and Java. Compiled languages build to a temp binary and run.
- **Per-file drawings** are saved with the project, so your annotations travel with the code.
- **Export** the combined *code + sketch* as a PNG snapshot, or the drawing alone as PNG or SVG.
- **Remembers your session** — last project, open tabs, mode, terminal height, and window size are restored on launch.
- **Native window controls** on Windows, plus a **native macOS feel** — hidden-inset title bar, native vibrancy outside large graph views, and a dark palette shared by the editor, terminal, and canvas.

---

## Tech stack

| Layer | Choice |
|-------|--------|
| Shell | Electron 44 |
| Build | electron-vite 6 + Vite 8 |
| UI | React 19 |
| Editor | Monaco Editor (`@monaco-editor/react`) |
| Canvas | Excalidraw (MIT) |
| Terminal | `@xterm/xterm` + node-pty |
| Graph | Babel parser, D3 force layout for small views and paged layouts for larger maps |
| Packaging | electron-builder (Windows NSIS `.exe`, macOS `.dmg`) |

---

## Requirements

- **Windows 10/11 x64** with Windows PowerShell 5.1, or **macOS** on Apple silicon.
- **Node.js 24** recommended for building from source. The packaged app includes its own runtime.
- At least one language toolchain on your `PATH` (e.g. `python3`, `node`, `clang++`, `go`, `rustc`). The app detects what you have and reports it in the sidebar.

> Java note: macOS ships `/usr/bin/java` and `/usr/bin/javac` as *stubs* that only prompt you to install a JDK. Code Canvas detects that and tells you to install a real JDK (e.g. `brew install openjdk`) instead of failing cryptically.

---

## Install

For beta testing, use a copy of a trusted project and back up its hidden `.sketch` folder. The beta uses the same app name and settings as the stable version. Installing it may replace the existing app.

Download your platform's installer and `SHA256SUMS.txt` from the same release. If reviewing a [Desktop builds](https://github.com/Rhythm2006/Code-Canvas/actions/workflows/desktop.yml) run, extract the matching platform archive first. Stop if the checksum differs.

**Windows** · Run `Code-Canvas-<version>-x64-Setup.exe` and choose an install location. The installer is unsigned, so Windows may display a SmartScreen warning. Verify its SHA-256 against the included checksum before running it.

```powershell
Get-FileHash .\Code-Canvas-*-x64-Setup.exe -Algorithm SHA256
Get-Content .\SHA256SUMS.txt
```

**macOS (Apple silicon)** · Open Terminal in the download folder and verify the DMG.

```bash
grep -E '  Code-Canvas-.*-arm64\.dmg$' SHA256SUMS.txt | shasum -a 256 -c -
```

If the check reports `OK`, open the DMG, drag **Code Canvas** into **Applications**, eject the disk image and launch the copy in Applications. To verify the installed bundle, run the following command.

```bash
codesign --verify --deep --strict --verbose=2 "/Applications/Code Canvas.app"
```

The Beta 2 Mac build has an ad-hoc signature to check bundle integrity. Apple has not verified the developer or notarized the app. If macOS says it cannot verify the developer and you trust this build, use **System Settings → Privacy & Security → Open Anyway** after the first launch attempt.

If the checksum or signature fails, or macOS reports that the app is damaged, stop and check that you downloaded the latest Mac artifact and replaced the old app. Keep Gatekeeper enabled. You can also run the app from source using the instructions below.

---

## Build from source

```bash
npm ci
npm run dev
```

Run the commands in PowerShell on Windows or Terminal on macOS. The pinned version of node-pty ships native binaries for both platforms. On Windows, install the toolchains you need and restart the app after changing `PATH`. For C or C++, use GCC/MinGW-w64 or Clang.

### Scripts

| Command | What it does |
|---------|--------------|
| `npm run dev` | Launch the app with hot reload |
| `npm run build` | Compile main, preload, and renderer into `out/` |
| `npm test` | Run graph, storage and shell tests |
| `npm run benchmark:context -- /path/to/axios /path/to/vue` | [Check 58 source questions offline](docs/context-benchmark.md) |
| `npm run benchmark:features -- /path/to/axios /path/to/vue` | Check change plans, suggested tests, static paths and exact call lines on the [pinned fixtures](docs/graph-benchmark.md) |
| `npm run benchmark:architecture -- /path/to/axios /path/to/vue` | Check starting files, map size and evidence on the [same fixtures](docs/graph-benchmark.md) and Code Canvas |
| `npm run benchmark:resolution -- /path/to/axios /path/to/vue` | [Compare source links and locations with TypeScript](docs/graph-benchmark.md) |
| `node scripts/benchmark-accuracy.mjs <checkouts>` | Check entry suggestions and 21 offline questions on [five pinned projects](RELEASE-CHECKLIST.md#phase-92--architecture-and-answer-accuracy) |
| `npm run benchmark:readiness -- <folder> ...` | Compare scanned relative references with TypeScript and check warm scans and architecture maps |
| `npm run benchmark:desktop` | After building, measure idle and zoom frame rates, run 10 search and focus cycles on 1,000 files and 100 cycles on 10,001 files, then expand the index in Electron |
| `npm run benchmark:session -- <large-folder> <second-folder> [rounds] [minimumPaths]` | After building, alternate between two local checkouts, expand the map, preview 12 files in AI context and verify refresh and project switching. Defaults to five rounds and at least 50,000 paths in the first folder. [Results and limits](RELEASE-CHECKLIST.md#real-desktop-sessions) |
| `node scripts/benchmark-progressive.mjs` | Verify five scans of a disposable 50,001-file import cycle, including late resolution and cache reuse |
| `npm run test:desktop` | After building, exercise navigation, the graph, editor, terminal, interrupted saves and restart with temporary projects |
| `npm run rebuild` | Optional local rebuild of node-pty with a native compiler |
| `npm run icon` | Regenerate `build/icon.icns` from the rendered SVG |
| `npm run dmg:art` | Re-render the `.dmg` window artwork at 1x and 2x |
| `npm run pack` | Unpacked desktop app in `release/` — quick packaging smoke test |
| `npm run dist` | Build an installer for the host platform into `release/` |
| `npm run dist:win` | Build the x64 NSIS installer on Windows |
| `npm run dist:mac` | Build the arm64 DMG on macOS |
| `npm run checksums` | Write `release/SHA256SUMS.txt` for the built artifacts |

Run `npm run checksums` after packaging. The installer and `SHA256SUMS.txt` will be in `release/`.

---

## Explore a project

### First five minutes

With a folder open and no editors active, pick one of three questions. **Where should I start?** shows the system map and suggests entry points. **How does a feature work?** searches saved code by name. **What might a change affect?** opens the planner. These views are also available under **Graph**.

Try this walkthrough with a local copy of [Redux](https://github.com/reduxjs/redux). No dependency installation or script execution is needed.

1. Find the suggested entry point in **Architecture → System**. Open `src/index.ts` and check what it exports.
2. In **Files**, search for `createStore.ts`. Use ↑ and ↓ to choose a result and Enter to select it. **Focus** shows neighbors. Click the link from `src/index.ts` and check the source line. Dotted links carry types only.
3. Choose **Impact** to see possible dependents. Then use **Plan change** with “Change createStore”. Inspect the proposed test and preview the evidence before adding a task.

![Redux createStore and its immediate neighbors](docs/redux-focus.png)

![Change plan with a suggested test for createStore](docs/redux-plan.png)

The scan prioritizes source folders over tests, examples and documentation. If the map is partial, open a smaller package folder. A missing connection can mean that a file was skipped, the import was computed, or the language lacks a parser. A suggested entry point is a starting hypothesis.

### Navigate a map

![Hovering App.jsx in the Code Canvas source graph](docs/project-graph.png)

[Watch the graph settle, highlight connections and zoom](docs/graph-exploration.webp)

Open a folder and select **Graph** (`Ctrl+Shift+G` on Windows or `⌘⇧G` on Mac). The graph reads saved files locally. It refreshes when you enter Graph, return from another app, save, or change the file tree. Use **Refresh** to pick up other changes immediately.

- **Explore by hovering.** Bigger dots have more connections. Hover a file to see its direct neighbors and dim the rest. Zoom at the pointer to reveal more names. Click a line to inspect it. If a relative import names an existing JavaScript file, the inspector flags an indexed TypeScript sibling that a compiler might choose instead. Tab and Enter also work.
- **Follow dependencies.** An arrow from `main.ts` to `utils.ts` means that `main.ts` references `utils.ts`. Select a file to see **Outgoing** links and **Backlinks**. Backlinks include code, notes and manual links. **Focus** shows just the selected file and its direct neighbors. **Open file** takes you to the editor.
- **Return to a file.** On maps with more than 160 files, clearing a selection leaves up to six recently viewed paths in the side panel when the workspace is wide enough. Select a path to return to it. Close the panel to clear the list and use the full map width. The list stays local to the open graph.
- **Add a link.** Select a node, choose a destination under **Add connection**, and click **Link**. A dashed line marks the new relationship. Use **×** beside a manual link to remove it. Automatic links follow the source code.
- **Explore large maps.** Use the arrows at the bottom to browse pages of 160 nodes. The selected node can stay visible as an extra node on another page. Lines connect visible nodes only. A notice appears if more than 720 lines would be drawn. Search jumps to a file’s page. Choose **Focus** to bring in direct neighbors from other pages, or use **Outgoing** and **Backlinks** to follow individual connections. The inspector and impact analysis use the complete scan.
- **Inspect a dense map.** Ordinary lines share a drawing pass, but each keeps its own pointer and keyboard target. Manual and type-only links keep their distinct styles. To see a direction on every connection, enable **Always show arrows** in Graph settings. On Mac, opening a graph with more than 160 files temporarily switches the sidebar and toolbar to a solid dark background. The translucent background returns when you leave Graph.
- **Organize the view.** Drag a node to pin its position, drag the background to pan, and scroll to zoom. **Fit** centers the current view. The sliders button opens **Graph settings**. Turn on permanent arrows or file-type colors there. **Auto layout** clears all pins. Hide **Isolated files** to reduce clutter. Use the search box to locate any indexed path, including hidden nodes.
- **Share your map.** **Export graph PNG** captures the current workspace. Manual links and positions live in `.sketch/graph.json` as project-relative paths. They travel with the folder between operating systems. Renames and deletions in the Explorer update those paths. Renaming a file does not rewrite source imports.

The map uses the system’s reduced-motion preference. With reduced motion on, changes to the layout and zoom take effect immediately.

### Prepare AI context from a selection

Open **Graph → AI context**. This preview works offline without a model, account or API key. It uses saved files, so save any edits and refresh the graph first.

![A preview tracing a proposed change through three selected files](docs/ai-context.png)

1. Add up to 12 files or Markdown notes. You can also select a file in **Graph → Files** and choose **+ Add to AI context**. Linked neighbours appear first in the picker. Only the files you select enter the preview.
2. Choose **Explain connections**, **Review a change** or **Plan tests** and optionally type a question. The first file is the focus. Use **Focus here** to change it. A question takes priority over the default reading order.
3. Choose **Source answer** for an offline lookup. Try “Where is createApp defined?” to find a selected declaration. For “What is the timeout?”, enable **Excerpt** on the file that defines it. Click a result to open the matching source. When there is no matching evidence, try selecting the file containing the definition or using its exact identifier.
4. Return to **Preview** to review the text before sharing. For example, if a cart imports a rate from an API that re-exports it from a tax module, select all three files and focus on the tax module. The preview traces the cart through the API to the tax module. Leaving the API out also removes that path. Manual and Markdown links stay separate from code impact.
5. Click a bracketed source number to open its file or jump to a verified line when available. Following a citation closes the panel. The file selection survives the trip to the editor. Questions, optional excerpts and answers last only while the panel is open.
6. **Copy preview** puts the displayed text on the system clipboard. **Save Markdown** opens a local save dialog. These actions work without Ollama. Review the text before copying it, saving it in a shared folder or pasting it into any other service.

**What the preview includes.** It starts with relative paths, declaration names, line numbers and links within your selection. It omits task descriptions, drawings and source bodies by default. For files with a saved content hash, **Excerpt** uses up to 30 lines within a 2,400-character budget per file. With search terms it chooses source windows around matching names, assignments and calls. Editing the question updates the windows. With no search terms it starts at line 1. Only opted-in files supply source text. An excerpt can contain references to other files. Built-in filters exclude common sensitive paths and reject suspected credentials, but they can miss private data. Check the preview yourself. There is a 16,000-character limit, with up to eight declarations per file and 36 listed connections.

**Resolve ambiguous questions.** If two files declare `start`, open **Source answer** to inspect the possible matches. Try “Where is start defined in server/main.ts?” or remove the other file. Evidence mode waits for clarification when there are competing definitions. For a direct connection, ask “Does server/main.ts import server/routes.ts?” Reversing the paths asks a different question. An unknown answer can mean the scan or selection lacks enough evidence.

**What a source answer means.** Questions asking for live values or execution counts can require logs or a debugger. In evidence mode, an empty candidate list prevents sending the question to Ollama. The lookup uses the selected graph and can parse literal settings and call sites in opted-in JS and TS excerpts. A value at a line can be changed later. A call in a conditional branch might never run. Comments and similar names can appear in nearby lines. Check the file and line before relying on a match.

**Optional local answers.** Install [Ollama](https://ollama.com/) separately and download a local text model that fits your computer. Start Ollama, then click **Find Ollama models**. Discovery requests the installed model list without sending project text. Choose a model, click **Ask Ollama**, review the preview and choose **Send preview**. Use **Stop** to cancel. Free-form responses are capped at 240 generated tokens. A request times out after two minutes. If this happens, reduce the excerpts or try a smaller model. Source answer stays available offline.

**Evidence mode.** In **Explain connections**, typing a question enables **Limit Ollama to cited facts or Unknown** by default. The model can select up to five source IDs or indicate missing evidence. Code Canvas displays the corresponding observations from your preview. If there are no matches, add evidence or change the question before asking. A model can still choose irrelevant facts or miss an important step. This mode requires an Ollama version that supports structured output.

Clear the checkbox to request a free-form draft. Change reviews, test plans and prompts without a question also use drafts. Every model request requires preview approval.

Code Canvas connects only to the service listening at `127.0.0.1:11434`. It rejects redirects and models identified as remote. Use a trusted local installation and disable cloud features in Ollama if you require offline operation. The app cannot control what another process does with received data. Answers appear as plain text. Only references that match a source number in the preview are clickable. For a free-form draft the Answer tab shows the local evidence first. Expand **Model response** to inspect the original wording. Code Canvas flags missing or invalid references. An exact match requires a whole observation and its own citation. Paraphrases require review, even when correct. The checker cannot prove that a model’s interpretation is correct.

### Plan a change from a goal

Open **Graph → Plan change**, describe the goal and choose **Build plan**. You can also select a result in **Features** and choose **Plan this change**. Planning reads the saved project locally. It needs no model, API key or network connection.

![A change plan showing the dependencies and tests around createApp in Vue](docs/change-plan.png)

1. **Choose a starting point.** For example, try *Change the default timeout* in Axios v1.7.9. The planner suggests the `timeout` setting at `lib/defaults/index.js:132`. Check the source before accepting a suggestion. The search ranks identifiers and paths, tries a small set of related terms such as login and authentication, and marks those matches with ≈. It cannot infer an arbitrary requirement. If there is no match, try a name from the code.
2. **Inspect the evidence.** Select a node or arrow on the map and open its source. The map shows up to 12 files around the selected match. The impact list follows saved dependencies back to possible consumers. Manual links, notes and type-only imports do not count. Missing or dynamic imports can leave gaps.
3. **Follow a possible call path.** Try *Change request to getAdapter* and select a route under the map. Each step links to a declaration or call site. For JS and TS the planner suggests up to 24 paths from direct callers and destinations within six outgoing steps. Use **Features** for longer searches. Imports alone cannot establish a call or runtime order.
4. **Review tests and tasks.** Linked tests and similar filenames are leads. Confirm coverage yourself. Choose **Review tasks**, edit titles and uncheck any steps you do not want. **Add to board** saves the selected steps together in the local task board, in order. Each requires the previous selected task. Open **Tasks** to edit descriptions, files or prerequisites. Planning never edits the source or runs tests. Keep sensitive information out of the goal because saved task descriptions include it.
5. **Optional AI context.** Preview the eligible files and selected call evidence under **Review a change**. This preview has its own selection. It leaves the main AI context selection alone and omits the typed goal and task text. You can add a question inside the preview. Sending to a local model still requires confirmation.

Unsaved drafts stay in the graph session. Rebuilding a plan, selecting a different starting point or changing the route resets the checklist. Saved tasks remain in `.sketch/workspace.json`. Source references in their descriptions are snapshots.

### Plan a change with tasks

Use **Graph → Tasks** to see the project board. From **Graph → Files**, select a file or a Markdown note and choose **+ Add task** to start with that file already linked.

![Planning work on Code Canvas with linked files and blockers](docs/tasks.png)

1. Give the task a title, priority and optional description. Link files and Markdown notes with the picker. **Related in Graph** suggests up to four neighbours of the linked files. Hover over a suggestion to see the connection. Only the files you choose are added.
2. Save a second task and choose the first one under **Add prerequisite**. The second card shows **Blocked by** until the first is done. Click a blocker to inspect it. The **Required by** list shows what depends on it.
3. Drag a card between columns or use its status menu. Cards are sorted by priority. **Ready** shows unblocked tasks in **To do**. Search matches titles, descriptions and paths. The progress bar always counts the full project.
4. Open **Task map**. Large dots represent tasks. A solid arrow points to a prerequisite and a dashed line connects a file or note. Click a task to edit it or a file to inspect it in **Files**. Drag nodes to rearrange the current view.
5. In **Files**, a ring shows the linked work with the most urgent state, in order of blocked, in progress, to do and done. Select a file to see every linked task. Code impact counts only source dependencies.

![Task prerequisites and the files involved](docs/task-map.png)

A blocked task can be in progress. It can only move to **Done** after all its prerequisites are complete. To reopen a prerequisite of a completed task, reopen the dependent task first. The app rejects circular prerequisites. Deleting a task removes its prerequisite links and keeps project files intact.

Tasks stay in the project's local `.sketch/workspace.json` alongside boards and layouts. There is no account or automatic online sync. Review descriptions and paths before sharing this file. Explorer renames update links, and Explorer deletions unlink the affected paths. If an external move leaves a file unavailable, remove its link and select the new path. The project supports up to 1,000 tasks and 6,000 planning links within the shared 16 MiB workspace limit.

### Find a feature and trace its calls

Open **Graph → Features** and enter a name such as `request`, `timeout` or `createApp`. The first visit indexes saved JavaScript and TypeScript source in the project worker. Search covers indexed paths, declarations, methods, selected object keys and named call sites. Turn on **Include support files** to search tests and tools by path and top-level declaration. Search matches names and paths, so try identifiers used in the project.

1. Select a function or method, then choose a reachable destination. Code Canvas draws one shortest static path of up to 12 steps. Select a step to open the declaration, or the arrow between steps to open the call. **Import evidence** shows the import and any explicit re-exports behind a cross-file step.
2. Use **Start here** to continue from an intermediate step. The incoming list lets you explore callers. **Focus file** shows the endpoint’s neighborhood. **Trace file dependencies** switches to a separate path through files. A file import alone establishes no function call.
3. Choose **Add path to AI context** to review the eligible files and cited steps in the preview. The route includes intermediate re-export files. Removing a required file removes the route from the preview. Source excerpts still require individual opt-in. Opening a preview sends nothing.

For example, in Axios v1.7.9 search for `request`, choose `Axios.request` and trace to `getAdapter`. The route passes through `Axios._request` and `dispatchRequest`. The call through `.call()` appears on line 178 of `lib/core/Axios.js`. The asynchronous interceptor branch can follow a different route.

**Limits.** A static path shows call sites that could connect. Conditions, overrides and callbacks determine what actually runs. The index uses lexical bindings and explicit imports and re-exports. It marks inferred method targets and leaves unresolved named calls available for inspection. Computed calls, wildcard exports, CommonJS bindings, anonymous callbacks and dynamic dispatch can leave gaps. Files with syntax or scope errors may have only file-level information. The worker limits feature facts to 4,000 per file and 48,000 per project, in addition to the regular scan limits. It never runs the inspected code.

### Find your way around a project

Open **Graph → Architecture → System** for a local map of the project. This is the first graph view for projects with at least 20 indexed files, a detected code dependency and no saved groups or layouts. **Files** lets you search the entire index and browse large maps page by page. No AI model, network service or API key is required.

1. Pick a file under **Where to start**. A declared file matches an indexed path in a package manifest. Suggestions use filenames, source dependencies and re-exports between packages. For example, Axios declares `index.js` as an export. Its import leads to `lib/axios.js`.
2. Select an area to see its dependencies and the areas that use it. Select an arrow, then a file pair, to inspect the original relationship. Use **Explore** to look inside a group. The breadcrumb above the map takes you back up. Counts and arrows cover only the current view.
3. Select a file to focus its neighbors and see available symbols. Return to **Architecture** to resume the map. Turn on **Include support files** to see tests, tools, examples, documentation and configuration at the top level.
4. Check **Package declarations** for recognized libraries and frameworks. Select one to open its manifest. A development dependency may only be used for tooling or tests.

Areas follow the folder structure. Sibling packages retain separate identities even when their names share a prefix. **More areas** and alphabetical pages help you browse wide folders. Check the files behind an arrow to see which ones are connected. In large flat directories the map groups nearby dependencies, then batches the remaining files by path. It shows up to ten source groups at each level. Classifications can miss unconventional project structures. The system map is generated locally and leaves saved groups and layouts alone.

Open **Graph → Overview** for the longer list of possible starting points. To see which files a change might affect, pick a file under **Most referenced**. To inspect a dependency loop, choose a file under **Dependency cycles**.

![Project overview using Code Canvas as the example](docs/overview.png)

The most referenced list counts distinct importing files across the scan, including tests. Each cycle group contains files that can all reach one another. The overview uses the current scan of saved files and their local modification times. Scan limits and unresolved imports can affect the results. No API key, network service or language model is needed.

### Organize an architecture view

In **Graph → Architecture → Folders & groups → Groups**, choose **New group**. Select files from any folders, give the group a name and save. The green group can expand just like a folder. Each file belongs to at most one custom group. Use **Groups → Use folders only** to return to the directory structure. Neither action moves project files.

![Knowledge graph files in a custom group across several directories](docs/custom-groups.png)

Expand the areas you need, drag nodes into place and adjust zoom. Choose **Layouts**, enter a name and save. Click that name to restore the view or use **Update** to replace it. Layouts share current group membership and save group visibility, expanded folders, pinned positions, camera and display options. Changing the grouping resets the current positions. Save the layout first to keep them.

### Draw a map from the code

Choose **File board** while editing, or **Graph → Files → Sketch file** after selecting a file. To attach a drawing to a unique JavaScript or TypeScript declaration, choose **Expand symbols → Connections & notes → Sketch symbol**. For a project-wide drawing, choose **Graph → Overview → Project board**.

![A board showing ProjectGraph.jsx, its neighbors and a design note](docs/file-board.png)

1. Choose **Map related files** on a blank board. It places the attached file or a project hub beside up to three incoming and three outgoing neighbors. A symbol board uses its containing file for this map.
2. Add a file, Markdown note or custom group from **+ Code or note**. Green dashed arrows follow code dependencies. Purple dashed arrows follow note references and manual graph links. They update from the latest graph scan when you reopen the board.
3. Use **Pen**, **Rectangle**, **Ellipse**, **Text** or **Sticky** to explain the design. Drag an **Arrow** between shapes to keep them connected. Solid arrows belong to the drawing. Use **Select** to move or recolor items. Double-click text to edit it. Drag empty space to pan, scroll to zoom and use **Fit board** to see everything.
4. Choose **Save board** or press `Ctrl+S` / `⌘S`. Saving an empty board removes its drawing. **Export PNG** captures the visible area. Double-click a card to open its file or group. **Open source** returns to the attachment. Navigation saves pending board edits first.
5. Return through **Overview → Drawing library** or the preview at the file or declaration. **Relink** moves a drawing to an available project, file or declaration slot. Each slot holds one board. If a declaration becomes ambiguous or disappears, its sketch remains in the library.

Groups, layouts and native SVG board data are stored as JSON in `.sketch/workspace.json` with project-relative paths and a 16 MiB limit. Copy this hidden folder with the project. Explorer renames update those paths. After external moves or declaration renames, use **Relink**. Check sketches and notes for private information before sharing the folder. A stale or unreadable workspace blocks saves. Export any unsaved view as a PNG before closing and refreshing. Existing **Draw** overlays still use their original Excalidraw format.

### Explore architecture and follow an export

Choose **Graph → Architecture → Folders & groups**. Folders represent real paths in the project. Larger folders contain more indexed files. Each arrow groups code dependencies from one area to another. Thicker lines indicate more connections. The overview ranks files by the number of distinct files that depend on them.

![Code Canvas showing the two folders that use its shared layout module](docs/architecture.png)

- Select a folder and choose **Expand folder** to see its contents. Use the minus button for that folder to collapse it. Architecture pins are separate from pins in **Files**. Save a layout to keep them across sessions.
- Select a line to see each file pair and relationship. Choose a pair to inspect its evidence in **Files**. Markdown references and manual connections stay out of the dependency counts.
- Choose a JavaScript or TypeScript file from a folder, then **Connections & notes** below a declaration. Select an import to jump to the statement. This follows explicit ES module imports and re-exports, including renamed bindings. Wildcard exports, namespace access, dynamic imports, CommonJS and type-only imports are outside this symbol view. A static import does not prove a runtime call.

![Locations importing the shared layout function](docs/symbol-connections.png)

### Keep notes with your code

In **Files**, select a file and use **Add file note**. For a declaration, use **Expand symbols → Connections & notes → Add symbol note**. Enter a title to create a Markdown file under `notes/` and open it for editing. The app never replaces an existing note with the same filename.

Keep the generated project-relative wiki link, such as `[[/src/prices.ts#total]]`. Select the note in **Files** to follow that link back to the declaration. A name must match one top-level declaration in that file. If the file or name changes, update the Markdown link manually. Copy the notes with your project to keep them on another machine.

### Trace a change before editing

![The highlighted route from checkout.ts through index.ts to prices.ts](docs/impact.png)

1. Find a file such as `prices.ts` and select **Impact**. Choose a depth to see direct and indirect dependents. Click a result to highlight its shortest path back to the selected file. A dependency cycle shows a path back to the start.
2. Select a connection with the mouse or press Enter on it. You can also choose the relationship type beside a file in the inspector. For parsed JavaScript and TypeScript connections, each occurrence shows the saved statement and line. Click a statement to select it in the editor.
3. Return to **Graph** to resume at the same zoom and selection. Choose **Expand symbols** on a JS or TS file to search its top-level functions, classes and exported values. Pick a name to jump to its declaration. **Back to graph** restores your map.

Impact follows saved code dependencies. Dotted type-only links remain visible in Files. Architecture, dependency cycles and change impact exclude them. A file that imports both a type and a value retains its dependency. Notes and manual links stay in backlinks. Static paths show where to investigate a change and cannot prove that a function runs. Check the scan warnings for incomplete results. Save unsaved edits and refresh before jumping to a changed file. The analysis runs on your machine without an AI account or API key.

### What gets connected automatically?

| File type | Detected references |
|---|---|
| JavaScript and TypeScript, including JSX and TSX | Relative imports, configured aliases, workspace packages, re-exports, literal dynamic imports and `require()`, including extensionless and directory-index references |
| Markdown | Local links such as `[entry](src/main.ts)`, and wiki links such as `[[Plan]]` and `[[Plan#Design\|Overview]]` |
| Python | Common local `import` and `from … import` statements |
| C/C++ | Quoted local includes |
| CSS/SCSS | Quoted `@import` and `@use` paths |

For example, save `export { sum } from './math'` in `index.ts` beside `math.ts`. The graph shows a **re-export** edge. A note containing `[[index.ts]]` adds a backlink from the note. Use **Expand symbols** to explore a file even when nothing imports it yet.

**Follow an alias.** If a project maps `@app/*` to `src/*`, selecting an import of `@app/cart` can take you to `src/cart.ts`. Inspect the connection to see the matching statement, line number and how it resolved. Expand **Inspect** in the scan warning to open the first 100 unresolved local imports or check an incomplete configuration.

Resolution uses the nearest `tsconfig.json` or `jsconfig.json`, local config inheritance, `baseUrl`, exact and single-wildcard `paths`, and simple workspace globs in package manifests or `pnpm-workspace.yaml`. It can follow common package entries and export subpaths that point to indexed files. External packages, generated files outside the scan, custom bundler plugins and complex conditional exports can leave gaps. Package names without a local match are normally treated as external.

The scanner skips symlinks, common dependency and output directories, and unsupported formats. The first scan lists up to 12,000 files across up to 3,000 directories. When more files or directories are available, choose **Scan up to 24,000 files** above the map. Each step raises the file limit by 12,000 and the directory limit by 3,000, up to 60,000 files and 15,000 directories. The existing map stays visible until the worker returns. Search and link resolution then use the expanded index. The extra steps leave the following analysis limits in place. It records up to 100,000 automatic links, 125,000 reference locations and 24,000 declarations. The per-file limit is 512 KiB. Once the 24 MiB detail budget fills, the scanner can read up to 128 MiB of additional JavaScript and TypeScript for file links alone. These scripts have no symbol or feature analysis. A partial map can omit dependencies even when the file appears in search. Check the warning and open a smaller folder if you need more detail. Computed imports and language-specific build rules may need manual links. The graph never executes project code.

---

## Using it

1. **Open Folder…** to pick a project — or choose one from the **Recent** list on the welcome screen.
2. **Write code.** Open files from the Explorer; they appear as tabs.
3. **Run** (or `⌘↵`) to compile and execute the active file. It saves first, so you always run what you see.
4. **Draw** — press `⇧Tab` or click **Draw** — and sketch directly over the code.
5. **Export** a snapshot of code + sketch, or just the drawing.

### Recovering a save

**After a crash**, reopen the project and check the file in the editor. Code Canvas writes a replacement beside the original and flushes its contents before renaming it. If an interruption left a temporary file, look in the same Explorer folder for **Recovery copy · filename**. Open it separately, compare the text against the original and copy back only the changes you want. The copy may be incomplete. Remove it once you have checked your work, especially before sharing or committing the folder. Edits that never reached a save can still be lost.

**If a save fails**, keep the tab open. Check free space and write permissions in the folder. A linked file needs a separate regular copy. If the file changed outside Code Canvas, copy your edits somewhere safe and compare them with the current file before retrying. When another tool changes the drawings file, Code Canvas keeps the external version and writes the local scene to the conflict file named in the alert. Back up both files before choosing which version to use.

**Before upgrading**, quit the app and back up the project, including its hidden `.sketch` folder, and the Code Canvas user profile. Keep the original project path when restoring drawing overlays. On startup the app can fall back to `settings.backup.json` if it cannot read the latest session. The session stores the paths of open tabs. Keep your own backups of source files.

### Keyboard shortcuts

On Windows use Ctrl for ⌘, Shift for ⇧, and Enter for ↵. Use Alt+F4 to close the window.

| Shortcut | Action |
|----------|--------|
| `⌘⇧G` | Toggle the project graph |
| `⇧Tab` | Toggle **Code ⇄ Draw** |
| `⌘↵` | Save & **Run** the active file |
| `⌘S` / `⌘⇧S` | Save / Save all |
| `⌘N` | New file |
| `⌘O` | Open folder |
| `⌘W` / `⌘⇧W` | Close tab / Close window |

**In the Explorer:** `↑`/`↓` move, `→`/`←` expand & collapse, `Enter` opens, `F2` renames, `Delete` moves to the Trash. Right-click any entry for the context menu.

---

## Project structure

```
code-canvas/
├── build/                    # icon.png master → icon.icns, plus .dmg window art
├── scripts/
│   ├── render-icon.cjs       # rasterises the SVG icon via Electron
│   ├── make-icns.sh          # PNG → .icns via sips + iconutil
│   ├── render-dmg-background.cjs  # .dmg window artwork (1x + 2x)
│   ├── sync-excalidraw-assets.cjs # self-hosts Excalidraw fonts/locales
│   └── checksums.cjs         # SHA-256 for the built artifacts
├── electron-builder.yml      # Windows and macOS packaging
├── electron.vite.config.mjs
├── CHANGELOG.md
└── src/
    ├── main/index.js         # window + vibrancy, FS/IPC, toolchain resolver, PTY, menu
    ├── main/graph.mjs        # local reference scanner and layout
    ├── main/graph-store.mjs  # project-relative links and pins
    ├── main/platform.mjs     # terminal commands and path conversion
    ├── preload/index.js      # window.api bridge (contextIsolated)
    └── renderer/
        ├── index.html
        └── src/
            ├── App.jsx       # state, session restore, file ops, menu dispatch
            ├── App.css       # themed stylesheet
            ├── index.css     # design tokens
            ├── lib/monaco.js
            └── components/
                ├── FileTree.jsx     # tree + context menu + keyboard nav
                ├── ProjectGraph.jsx
                ├── Tabs.jsx
                ├── MonacoPane.jsx
                ├── DrawCanvas.jsx   # Excalidraw wrapper (self-hosted fonts)
                ├── Terminal.jsx     # xterm
                ├── Welcome.jsx      # empty state + recent projects
                └── Dialog.jsx       # modal prompts/confirms
```

---

## How it works

**One surface, two layers.** The editor fills the workspace and the Excalidraw canvas is absolutely positioned above it. The scene background is seeded transparent (`viewBackgroundColor: 'transparent'`) so the code stays readable through the strokes. A `mode-code` / `mode-draw` class decides which layer receives pointer events:

```css
.mode-code .canvas-wrap  { pointer-events: none; } /* draw layer is inert */
.mode-draw .editor-layer { pointer-events: none; } /* editor is inert */
```

**Drawing persistence.** The Draw overlay uses `<project>/.sketch/drawings.json`, mapping a file path to that file's serialized Excalidraw scene. It's written on a short debounce as you draw, and the `.sketch` folder is hidden from the Explorer. Because the sidecar lives inside the project, drawings are versioned and shared along with the code.

**Fonts ship with the app.** Excalidraw normally fetches its drawing fonts from a CDN at runtime, which a desktop build must not depend on. `scripts/sync-excalidraw-assets.cjs` copies the fonts and locale bundles out of `node_modules` into the renderer's public folder on every `dev`/`build`, and `window.EXCALIDRAW_ASSET_PATH` points at them — so text renders identically offline.

**The terminal is a real shell.** A single persistent PTY (`id: main`) starts at the project root using Windows PowerShell or your Mac shell. Switching projects starts a fresh shell. **Run** resolves a toolchain, prints a labelled divider, and *types* the command into that shell — so prompts, `stdin`, colours, and `Ctrl+C` all behave exactly as they do in a terminal. Starting a program that reads input is the normal case, not a special one.

**Toolchain resolution.** For each language the main process tries a list of candidate executables in order (e.g. C++ tries `clang++`, then `g++`) and uses the first one actually present, caching the result. If none is found you get a plain explanation instead of a confusing shell error.

**Session restore.** Settings live in a small `settings.json` under Electron's `userData` folder: last project root, open tabs, active file, mode, terminal height, window bounds, and recent projects.

---

## Known limitations

- **Build targets.** Windows x64 and Apple silicon macOS. The Mac app is ad-hoc signed. The Windows installer is unsigned.
- **Annotations are viewport-anchored.** Drawings don't scroll with the code, so long files read best in shorter chunks.
- **One terminal.** There's a single shell session, not a panel per project.
- **Java needs a real JDK** — the macOS stub is detected and rejected.

---

## Roadmap

- [x] **Phase A** — file management (create / rename / delete-to-Trash, context menu, unsaved-change prompt).
- [x] **Phase B** — `PATH` toolchain resolution and language runners.
- [x] **Phase C** — remember the session across launches.
- [x] **Phase D** — terminal controls, run banner, `⌘↵`/`⌘S`, tab and Explorer polish.
- [x] **Phase E** — drawing polish: clear, snapshot / PNG / SVG export, "has sketch" indicator.
- [x] **Phase F** — native menu, welcome screen with recent projects, `.dmg` packaging, docs.
- [x] **Release 1.0.0** — `.dmg` window artwork, `CHANGELOG.md`, release checksums, install docs.
- [ ] Link a shape to a line number; step-through presentation mode; a shared pointer for teaching.
- [ ] Auto-generated visuals — turn output into sticky notes, diagram a program's flow.
- [ ] Linux builds and signed installers.

See [`CHANGELOG.md`](CHANGELOG.md) for the release history.

---

## License

[MIT](LICENSE) © Rhythm Sanjeev. You're free to use, modify, and distribute Code Canvas, including commercially — just keep the copyright notice. It comes with no warranty.

The drawing engine, [Excalidraw](https://github.com/excalidraw/excalidraw), is MIT-licensed — so the app needs **no license key, no trial, and shows no watermark**. Its drawing fonts are shipped unmodified with the package under their own upstream licenses.
