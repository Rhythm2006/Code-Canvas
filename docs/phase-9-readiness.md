# Phase 9 release review

These results cover the [readiness branch build](https://github.com/Rhythm2006/Code-Canvas/actions/runs/50494096886). The existing Beta 1 draft still points to the earlier build. The website preview has not been deployed.

| Check | Result | Follow-up |
| --- | --- | --- |
| Cross-project analysis | 24 checkouts, one missing eligible reference | Check partial scans on additional large workspaces |
| Answer reliability | 58 offline cases passed, six constrained local model selections matched | Measure open-ended answers and ambiguous multi-file prompts |
| Graph usability | Focus, search, pins, zoom, export and evidence tests passed | Profile dense-map memory and input latency on hardware |
| Onboarding | All three entry points work, Redux walkthrough completed | Run the five-minute study with first-time users |
| Stability | 81 unit tests and both native installer jobs passed | Test upgrades, forced termination and long sessions |
| Launch | Draft untouched, website preview tested locally | Review signing, public download and distribution separately |

## 1. Unfamiliar projects

We scanned 24 independent checkouts without installing their dependencies or running their scripts. Each checkout below links to the exact revision. The sample spans Node servers, UI frameworks, developer tools, state management, Python and Go. It was selected for variety. It does not establish a population accuracy rate.

* 11,185 indexed files and 14,743 links across the sample. Six scans hit a limit. All 24 repeated scans returned identical links and symbols. The warm scans reused every parsed script.
* The TypeScript resolver supplied 12,191 comparable references. 12,190 matched the exact importer, statement line, column and target. The one missing reference was in Tailwind CSS. No compared location pointed to a different file. That fixture contains a NUL byte and the scanner skips it as potentially binary.
* The reference check covers literal relative imports, re-exports and direct `require()` calls in indexed JS and TS implementations. It omits declarations, dynamic imports, aliases and external packages. A dash means no comparable references. This measures recall on eligible references. It does not measure overall precision, AI accuracy or runtime behavior.
* “Stubs” counts resolutions to type declarations, which can differ from the runtime implementation. “Unresolved” counts references the TypeScript comparison could not resolve within the indexed files. This includes references beyond the scan boundary. Neither category enters the match ratio.
* The full architecture map accounted for every indexed file and every static dependency in each scan. Entry points are suggestions. For example, SvelteKit and Lit can still surface a tool package ahead of the public library. Flask uses Python import patterns. Gin has file navigation but no Go import parser.

| Checkout at tested revision | Files | Exact / eligible | Stubs | Unresolved | Suggested start |
| --- | ---: | ---: | ---: | ---: | --- |
| [chalk](https://github.com/chalk/chalk/tree/96a79b9fd859b1d0b9e2d2a6ea53803262f22a7f) | 21 | 1 / 1 | 10 | 1 | `source/index.js` |
| [commander.js](https://github.com/tj/commander.js/tree/6d7d1143f1a681dae2116f216cf255212a6208f8) | 197 | 138 / 138 | 4 | 0 | `index.js` |
| [date-fns](https://github.com/date-fns/date-fns/tree/a9739fb3e5384a810e90d7376446f6d84ecc5029) | 1000 (partial) | 2176 / 2176 | 11 | 685 | `pkgs/core/src/index.ts` |
| [express](https://github.com/expressjs/express/tree/43fca52d28a422c8be48fd489cbd4f2d6152bab6) | 177 | 160 / 160 | 0 | 0 | `index.js` |
| [fastify](https://github.com/fastify/fastify/tree/af612e69ae7fcd8bdc797e53922dc11f9066e663) | 388 | 278 / 278 | 271 | 4 | `fastify.js` |
| [flask](https://github.com/pallets/flask/tree/49943b5a94413a530761350f04e896f76e8d620e) | 139 | — | 0 | 0 | `src/flask/__init__.py` |
| [gin](https://github.com/gin-gonic/gin/tree/fb80bbdcf8d22f4e2fdc49adaae49ea2b58509f7) | 120 | — | 0 | 0 | — |
| [hono](https://github.com/honojs/hono/tree/e85c476c9122ce509be4d42e0f0500d45df02597) | 516 | 1122 / 1122 | 0 | 11 | `src/index.ts` |
| [immer](https://github.com/immerjs/immer/tree/f7ed8c8f61d4bff2b91ad4876dcd36b4514ed8bc) | 139 | 72 / 72 | 0 | 5 | `src/immer.ts` |
| [kit](https://github.com/sveltejs/kit/tree/7fdeddd2283edc46067fc08b8576da2182dee0c4) | 1000 (partial) | 837 / 837 | 10 | 17 | `packages/enhanced-img/src/index.js` |
| [koa](https://github.com/koajs/koa/tree/bdd436936346b3e078bbb1dd250896a57559fd43) | 119 | 110 / 110 | 0 | 5 | `lib/application.js` |
| [lit](https://github.com/lit/lit/tree/42d7d267dfecb5aeb5c72207a162b42027f9961a) | 1000 (partial) | 637 / 637 | 3 | 14 | `packages/localize-tools/src/index.ts` |
| [marked](https://github.com/markedjs/marked/tree/5bdbf062dea4dec764f685790db81c0173177288) | 870 | 74 / 74 | 0 | 14 | `bin/marked.js` |
| [p-limit](https://github.com/sindresorhus/p-limit/tree/a8a6fbec4e0e866d6d779b10889bb4f5567e70eb) | 11 | 1 / 1 | 3 | 0 | `index.js` |
| [pinia](https://github.com/vuejs/pinia/tree/f2077c78fa8825cb8a6e2e433c25783aedb91395) | 304 | 112 / 112 | 11 | 19 | `packages/pinia/src/index.ts` |
| [preact](https://github.com/preactjs/preact/tree/de320a8d1ddda6a1b67713479366f9d66c236ff9) | 294 | 226 / 226 | 29 | 3 | `src/index.js` |
| [react-router](https://github.com/remix-run/react-router/tree/0cdfce8f8ce17b8cacf7fdc5ce1cdb09d16237ea) | 1000 (partial) | 1310 / 1310 | 0 | 123 | `packages/react-router/index.ts` |
| [redux](https://github.com/reduxjs/redux/tree/82edd722b27385c2a42713d4ce4b30c8cf512b5b) | 304 | 159 / 159 | 0 | 11 | `src/index.ts` |
| [swr](https://github.com/vercel/swr/tree/8148ef012fd5b317d1e8ec2da4b2ca0673f63c0f) | 335 | 237 / 237 | 0 | 1 | `src/index/index.ts` |
| [tailwindcss](https://github.com/tailwindlabs/tailwindcss/tree/4a74dde2ee972de7f58548ac6f8b626ffc19f002) | 532 | 793 / 794 | 0 | 6 | `packages/tailwindcss/src/index.ts` |
| [vite](https://github.com/vitejs/vite/tree/e89f649086e1fe3b5a8fa73185bffafdae01ed41) | 1000 (partial) | 1140 / 1140 | 1 | 167 | `packages/vite/src/node/index.ts` |
| [vitest](https://github.com/vitest-dev/vitest/tree/eb03e649296d7eb08716bb824542d7056e13d74d) | 1000 (partial) | 1896 / 1896 | 6 | 19 | `packages/vitest/src/public/index.ts` |
| [zod](https://github.com/colinhacks/zod/tree/e3309646b9165cffa3e0af305d9c01f6167bc2da) | 636 | 675 / 675 | 0 | 1 | `packages/zod/src/index.ts` |
| [zustand](https://github.com/pmndrs/zustand/tree/e76346b36c1e29e4de747996748fda3b22cda6d9) | 83 | 36 / 36 | 0 | 10 | `src/index.ts` |

To repeat, check out the linked revisions into separate folders. From Code Canvas run `npm run benchmark:readiness -- <folder> ...`. Each output line contains one project's measurements. Compare results on the same machine and review changes in the denominators when file priority changes.

## 2. Evidence and local AI

A live local Qwen2.5-Coder 0.5B run used Ollama 0.6.8 with six single-file declaration questions and no excerpts. We asked where `validateConcurrency`, `limitFunction`, `createChalk`, `Chalk`, `createStore` and `createStoreImpl` were defined in p-limit, Chalk and Zustand. Initially the model selected an extra lowercase `chalk` declaration. After exact-case filtering all six selections contained only the expected source line. Each final prompt had one eligible fact, so this checks constrained selection and transport only. It does not validate free-form explanations or multi-step reasoning. Calls took 21–58 seconds under concurrent CPU load.

The separate [Axios and Vue benchmarks](graph-benchmark.md) matched all 1,304 expected references. The [context benchmark](context-benchmark.md) checks deterministic source answers. Its 58 questions include 12 requests with insufficient evidence. Automated unit checks also cover live-value questions and invalid model citations.

## 3. Graph navigation

The first dense-map trial timed out waiting for the view to settle after selection. The current app limits the first search page to 25 files, ranks exact paths first and handles arrow keys. Dense maps skip per-element entrance animation and opacity transitions. Camera zoom and navigation remain available. Tests cover zoom anchoring, hover, dragging, pins, keyboard search and inspecting evidence. A second dense-map check verified that a hidden node could not take focus, six visible edges kept their correct indexes and an import from item900 to item899 opened the right line. Impact included item901 as a consumer and excluded item899 as a dependency.

## 4. First use

The project start screen provides three questions for orientation, feature tracing and impact planning. A scripted Redux walkthrough found `src/index.ts`, selected `src/createStore.ts`, checked direct and indirect impact, then located `createStore.spec.ts` in the plan. See the [walkthrough](../README.md#first-five-minutes).

**Human acceptance still open.** Give a new user an unfamiliar checkout without hints. In five minutes, ask them to describe its purpose, find a feature, point to a supporting line and name one possible impact. Record elapsed time, incorrect claims and where they needed help. Automation cannot establish that experience.

## 5. Performance and stability

On a headless Linux runner with two shared CPU cores, `npm run benchmark:desktop` completed ten cycles over 1,000 files and 2,990 links. Each cycle searched, selected a file, focused seven nodes, restored all files and cleared selection. No page errors or crashes occurred. Median time for the two search inputs, selection and camera settling was 1.75 s (range 1.18–4.03 s). This includes automation and other workloads. It is not a frame-rate measurement.

In this initial test the summed working sets across Electron processes rose from 687 MiB to 1,245 MiB. This measure includes shared pages. It calls for profiling before stable distribution.

A separate diagnostic run reached 1,388 MiB after four seconds idle. A debugger-triggered garbage collection reduced DOM nodes from 252,949 to 29,414 and the working set to 630 MiB. This shows that memory was reclaimable in that run. The shipping app does not force collection.

The revised map keeps existing SVG elements when filtering a dense view. A repeat ten-cycle run finished without a crash, with median search-to-settle time 1.46 s (range 1.25–2.45 s). Memory still grew from 701 to 1,316 MiB. High temporary memory use remains open. The runs had different CPU contention and cannot establish a speedup.

In a separate scanner test, `node scripts/benchmark-graph.mjs` timed 100 and 1,000 files. The 100-file cold scan took 396 ms and a single-file refresh took 14 ms. For 1,000 files it took 3,266 ms and 135 ms respectively. Both refreshes parsed one file and reused the layout. These synthetic times exclude rendering.

One local run timed out waiting for the planner during a concurrent rebuild. The standalone rerun passed. The desktop suite exercises project switches, cancelled quits, failed saves, external file changes and restoring a pending sketch. It also checks that malformed drawing JSON survives opening a file and switching away. Crash recovery, full-day memory behavior and power-loss durability remain unverified.

## 6. Launch preparation

The website preview is packaged separately for review. It uses screenshots from the Redux walkthrough. At 375, 768 and 1440 CSS pixels both images decoded and the page had no horizontal overflow. Its stable download stays on 1.0.0. The preview does not offer a draft download.

Before public distribution, review installer identity warnings, test a browser download on clean machines and confirm the build to distribute. The Windows build lacks publisher signing. The ad hoc Apple silicon build lacks notarization. Test the stable-to-beta upgrade with a backed-up project and verify the checksum for each published asset. Keep the existing draft unchanged until release approval.
