# Phase 9.4 · Beta 2 review

**26 December 2026 · Review only.** [Source 712cb85](https://github.com/Rhythm2006/Code-Canvas/commit/712cb859f24851cd562b737743ee299a71720a0f) · [Desktop builds](https://github.com/Rhythm2006/Code-Canvas/actions/runs/52008646802) · [Download and upgrade checks](https://github.com/Rhythm2006/Code-Canvas/actions/runs/52009086578)

The candidate is suitable for a supervised beta review. Include the scan limits and platform warnings in any demonstration. A public launch still needs a distribution decision and approval. Observe first-time users before claiming they can understand a project in five minutes. Neither the public website nor an existing release was updated.

## Review downloads

Use the Actions archives below. GitHub may require sign-in and lists 26 March 2027 as the expiry date. Extract the archive and compare the installer with the SHA-256 here and in `SHA256SUMS.txt` before opening it. Back up your project, including `.sketch`, and use a copy. The beta can replace an existing installation and shares settings with it.

| Platform | Installer SHA-256 |
| --- | --- |
| [Apple silicon Mac](https://github.com/Rhythm2006/Code-Canvas/actions/runs/52008646802/artifacts/17934794969) | `9508951bb677bda21cebd0b0582e1cc64b8680de4ef3f66b7fb2f2ea1795af48` |
| [Windows x64](https://github.com/Rhythm2006/Code-Canvas/actions/runs/52008646802/artifacts/17935748196) | `775a7937c2b90570424227b9bf03a1f7e8263e6f51e389319e37b52194e141bd` |

Four separate hosted jobs used fresh Chrome profiles and short-lived GitHub Actions download URLs. The [download script](../qa/native-download.cjs) checks each archive against a pinned digest before extraction. It then requires the exact installer filename, matching checksum file and expected installer hash. The [installation script](../qa/native-install.cjs) checks the installed app name, packaged state, version and architecture. The earlier [Beta 1 verification](https://github.com/Rhythm2006/Code-Canvas/actions/runs/52007635850) is separate.

| Scenario | Result |
| --- | --- |
| Clean Mac installation | Verified the disk image and bundle identifier, copied the arm64 app, verified its ad-hoc signature and launched Beta 2. Gatekeeper rejected the app. |
| Clean Windows installation | Installed the x64 setup executable silently and launched Beta 2. Authenticode reported `NotSigned`. |
| Mac upgrade | Replaced a copy of the stable 1.0.0 application from the public release. The candidate reopened the project and restored the session. |
| Windows upgrade | Installed over the [Beta 1 review build](https://github.com/Rhythm2006/Code-Canvas/actions/runs/51972776800). There is no stable Windows release to test. The candidate restored the session. |

Both upgrades used a disposable profile with two open source files, a saved rectangle and an active tab. The check backed up the files, drawing and settings, confirmed that the installed application changed, checked the selected tab and one dependency, and compared both sources and the drawing byte for byte after the upgrade. On each platform the fresh and upgraded installations had the same `app.asar` hash. Both clean installations passed the desktop workflow, recovery after forced termination, settings backup and all 105 unit tests.

A successful scripted launch does not establish a warning-free first launch. The checks used temporary destinations, a direct download redirect and scripted installation. They do not cover a public download page, normal Finder or Explorer prompts, Intel Macs, Windows ARM or a manual user study. Hashes identify the tested bytes. Developer signing and macOS notarization remain open.

## What the 50-project audit measured

The [five hosted jobs](https://github.com/Rhythm2006/Code-Canvas/actions/runs/52008646777) checked 50 distinct pinned repositories once each, including 26 additions to the original 24. The sample was selected for variety. Neither repeat scans nor the separate Axios and Vue checks increased the project count.

* All 50 maps assigned every indexed path to an area and accounted for every detected dependency. All 50 warm scans reproduced the cold links and symbols. This checks internal consistency. Only source review can establish whether an area matches the maintainers’ design.
* The first scan indexed 87,377 paths and produced 75,923 links. Six scans reached a limit. Webpack reached 12,000 paths and 6,731 files received links-only analysis. Error and skip counters across the sample totaled 2,561 and 1,077 respectively. Some projects contain intentionally invalid parser fixtures. Missing evidence remains possible even without a limit flag.
* Median scan time was about 785 ms cold and 19 ms warm. The [initial audit](https://github.com/Rhythm2006/Code-Canvas/actions/runs/52007784862) stopped two shards because it assumed every parsed file would be cached. The revised check compares the resulting links and symbols and records the repeat work. Webpack reparsed two files, Prettier and Playwright one each. The other 47 projects reparsed none.

### Reference comparison

Across the 44 projects with comparable references, **55,260 of 55,425** matched the TypeScript Bundler resolver at the same file, statement line, column and target. The comparison covers literal relative JS and TS imports, re-exports and direct `require()` calls within the indexed files. It excludes dynamic imports, aliases, external modules, declarations and unresolved targets. We counted 2,079 declaration targets and 4,504 unresolved references separately. The benchmark now uses TypeScript’s declaration detection, including forms like `WebpackOptions.d.json.ts`. That reclassifies 11 earlier Webpack differences without crediting them as matches.

This measures agreement on eligible references. It cannot measure extra links, inferred runtime behavior, overall architecture quality or generated answers. A single syntax error can hide multiple imports. In particular, 160 of the 165 differences came from 21,845 references in paths classified as tests. Those paths are included in the headline count. The classification is a filename heuristic.

| Repository | Missing | Different target | Evidence and scope |
| --- | ---: | ---: | --- |
| Prettier | 131 | 0 | All in test paths. The first four recorded examples failed parsing on Flow syntax. Other examples were not individually classified. |
| Webpack | 26 | 0 | 24 in tests. The two other misses were in WebAssembly examples using `import source`. The parser rejected that syntax and also stopped at `import defer` in a hot reload test. |
| Babel | 4 | 0 | Three helper imports use explicit TypeScript paths while TypeScript resolves JavaScript siblings. The fourth is in a test fixture. |
| Tailwind CSS | 1 | 0 | An example in a test path contains a NUL byte. The scanner skips it as potentially binary. |
| Vite and Vitest | 0 | 3 | All three refer explicitly to JavaScript. The resolver selects a TypeScript sibling. The graph records the alternative for review. |

The five differences outside test paths are three Babel helpers and the two Webpack examples. Future parser work should exercise these source cases and verify that existing JS, JSX and TS references keep the same targets.

## Starting points

We compared the [previous ranking](https://github.com/Rhythm2006/Code-Canvas/actions/runs/52008090119) with the [candidate ranking](https://github.com/Rhythm2006/Code-Canvas/actions/runs/52008646777) on the same files. Three first suggestions changed. The links below show what a reader finds at each new starting point.

| Project | Earlier suggestion | Beta 2 suggestion and evidence |
| --- | --- | --- |
| Rollup | A workspace lookup stub | [The browser entry](https://github.com/rollup/rollup/blob/ac5581e14b14487d07605cd0dcc569d5eeb6078f/src/browser-entry.ts#L4) re-exports the bundler. [The Node entry](https://github.com/rollup/rollup/blob/ac5581e14b14487d07605cd0dcc569d5eeb6078f/src/node-entry.ts#L4-L5) also exposes watch mode. The default suggestion assumes no particular runtime. |
| Socket.IO | The component emitter helper | [The server class](https://github.com/socketio/socket.io/blob/14be6b2215da7c359cc3fd4cd7d5b8e0d1850f6f/packages/socket.io/lib/index.ts#L159) is in the source index of the package sharing the root name. The manifest points to compiled output, so this remains an inference. |
| TanStack Query | Angular devtools | [The shared query API](https://github.com/TanStack/query/blob/93928f33f3047c897f295c2e27b0354ed6aeec9f/packages/query-core/src/index.ts) includes the query client and cache. [React Query](https://github.com/TanStack/query/blob/93928f33f3047c897f295c2e27b0354ed6aeec9f/packages/react-query/package.json) depends on this package. |

The ranking now recognizes root entry files with source re-exports, dotted names and likely library indexes behind generated output. When two package indexes otherwise tie, direct and peer dependencies from other manifests can break the tie. Each consumer counts once. Development dependencies are excluded. An early attempt gave reuse enough weight to displace Vue’s public API with its DOM compiler. The separate Vue regression check caught that. Vue again leads with `packages/vue/src/index.ts`.

These cases helped tune the ranking. The sample cannot supply a blind estimate of how often the most useful file comes first. In particular, [pnpm’s suggested file](https://github.com/pnpm/pnpm/blob/4df684fec29babbc55a51d3152eb7f78e89b4b75/pnpm/npm/get-pnpm/src/index.ts) describes the downloader. It misses the [Corepack launcher](https://github.com/pnpm/pnpm/blob/4df684fec29babbc55a51d3152eb7f78e89b4b75/pnpm/npm/pnpm/bin/pnpm.mjs) and Rust implementation. For tRPC, the React integration can precede [the server API](https://github.com/trpc/trpc/blob/cc244082da130563811707d8d3bd0bbfef1c99dd/packages/server/src/index.ts). Gin and ripgrep have no suggested start. Treat unsupported languages as file navigation only.

## Regression checks

* The local unit suite passed 105 tests. Three new cases cover competing entry modules, dotted package names and package reuse.
* The separate Axios and Vue checks matched 142 and 1,162 source dependency pairs, including 255 cross-package Vue pairs. The architecture checks also passed on Code Canvas. Feature navigation followed Axios requests to the adapter and Vue application creation to the renderer. Change plans suggested the corresponding tests.
* The offline context suite found the expected evidence for 46 questions, declined all 12 unsupported questions and produced zero bad citations. Another 21 offline checks covered ambiguous names, import direction and source locations in Kit, Lit, Vite, Vitest and Preact. These 79 questions cover seven projects. No generative model was evaluated in this run.

## Reproduction

Use Node 24. In a clean checkout of the candidate, run `npm ci` and `npm test`. Run `node qa/project-audit.cjs` for all 50 checkouts, or add a shard number from 0 through 4 for ten projects. The script needs network access, Git and temporary space for one repository at a time. It checks out [the pinned revisions](../qa/projects.json) as data and checks for a clean Git state before and after scanning. It does not install dependencies or execute scripts from the samples. Each result is logged as a JSON line starting with `AUDIT`.

For the other local checks, use the exact Axios and Vue revisions listed in [the resolution benchmark](../scripts/benchmark-resolution.mjs). Pass both directories to the `benchmark:resolution`, `benchmark:architecture`, `benchmark:features` and `benchmark:context` npm scripts after `--`. Pass the parent directory of the five named checkouts to [benchmark-accuracy.mjs](../scripts/benchmark-accuracy.mjs). For native downloads, use the [verification workflow](../.github/workflows/review-qa.yml) on this review branch while the pinned artifacts exist. A rebuild requires new artifact IDs, fresh hashes and another installation pass.

## Results by repository

Each project links to the tested revision. *Partial* marks a scanner limit. The Files column counts indexed paths. Errors and skips are the scanner’s separate counters. A dash in the comparison column means no eligible references. Each timing is one run in milliseconds on a hosted Linux runner. Reparsed counts files parsed again on the second scan.

| Project | Files | Links | Exact / eligible | Errors / skips | Cold / warm | Reparsed | First suggestion |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| [babel/babel](https://github.com/babel/babel/tree/47844bcdf682e78c2723cd3afa199577c97c4471) *Partial* | 5,394 | 2,558 | 1,475 / 1,479 | 731 / 4 | 3,538 / 197 | 0 | `packages/babel-core/src/index.ts` |
| [BurntSushi/ripgrep](https://github.com/BurntSushi/ripgrep/tree/496a9db8afade4e21334133af92fabff15f7cf4e) | 153 | 8 | — | 0 / 0 | 81 / 5 | 0 | — |
| [chalk/chalk](https://github.com/chalk/chalk/tree/96a79b9fd859b1d0b9e2d2a6ea53803262f22a7f) | 21 | 12 | 1 / 1 | 0 / 0 | 84 / 1 | 0 | `source/index.js` |
| [colinhacks/zod](https://github.com/colinhacks/zod/tree/e3309646b9165cffa3e0af305d9c01f6167bc2da) | 636 | 704 | 675 / 675 | 0 / 0 | 1,727 / 28 | 0 | `packages/zod/src/index.ts` |
| [date-fns/date-fns](https://github.com/date-fns/date-fns/tree/a9739fb3e5384a810e90d7376446f6d84ecc5029) | 2,019 | 5,369 | 4,851 / 4,851 | 0 / 0 | 2,118 / 144 | 0 | `pkgs/core/src/index.ts` |
| [eslint/eslint](https://github.com/eslint/eslint/tree/1f911d79da7333141dcb4cc2ab6cd57da2aa9a11) | 2,162 | 2,038 | 1,748 / 1,748 | 23 / 2 | 2,657 / 76 | 0 | `lib/api.js` |
| [expressjs/express](https://github.com/expressjs/express/tree/43fca52d28a422c8be48fd489cbd4f2d6152bab6) | 177 | 154 | 160 / 160 | 0 / 0 | 263 / 9 | 0 | `index.js` |
| [fastify/fastify](https://github.com/fastify/fastify/tree/af612e69ae7fcd8bdc797e53922dc11f9066e663) | 388 | 794 | 278 / 278 | 0 / 0 | 850 / 14 | 0 | `fastify.js` |
| [gin-gonic/gin](https://github.com/gin-gonic/gin/tree/fb80bbdcf8d22f4e2fdc49adaae49ea2b58509f7) | 120 | 5 | — | 0 / 0 | 64 / 3 | 0 | — |
| [gofiber/fiber](https://github.com/gofiber/fiber/tree/7af275fb055d313c5a93df376c1cc71c7ca0602b) | 660 | 301 | — | 0 / 0 | 46 / 20 | 0 | `app.go` |
| [graphql/graphql-js](https://github.com/graphql/graphql-js/tree/8a3febf159540033a2d68fc5addfd3de20ad998b) | 616 | 2,049 | 2,175 / 2,175 | 0 / 0 | 1,269 / 19 | 0 | `src/index.ts` |
| [honojs/hono](https://github.com/honojs/hono/tree/e85c476c9122ce509be4d42e0f0500d45df02597) | 516 | 993 | 1,122 / 1,122 | 0 / 0 | 1,143 / 18 | 0 | `src/index.ts` |
| [iamkun/dayjs](https://github.com/iamkun/dayjs/tree/5dbb6d880be9b4e86d34e5d8272776db3374f70b) | 368 | 391 | 325 / 325 | 0 / 0 | 501 / 23 | 0 | `src/index.js` |
| [immerjs/immer](https://github.com/immerjs/immer/tree/f7ed8c8f61d4bff2b91ad4876dcd36b4514ed8bc) | 139 | 124 | 72 / 72 | 0 / 0 | 434 / 5 | 0 | `src/immer.ts` |
| [koajs/koa](https://github.com/koajs/koa/tree/bdd436936346b3e078bbb1dd250896a57559fd43) | 119 | 127 | 110 / 110 | 0 / 0 | 336 / 22 | 0 | `lib/application.js` |
| [lit/lit](https://github.com/lit/lit/tree/42d7d267dfecb5aeb5c72207a162b42027f9961a) | 1,726 | 1,099 | 1,064 / 1,064 | 0 / 1 | 1,434 / 59 | 0 | `packages/lit/src/index.ts` |
| [lodash/lodash](https://github.com/lodash/lodash/tree/2b5e6f7399a7b48005140b5d5c6bc6c0e62919a8) | 49 | 30 | 26 / 26 | 0 / 2 | 173 / 4 | 0 | `lodash.js` |
| [markedjs/marked](https://github.com/markedjs/marked/tree/5bdbf062dea4dec764f685790db81c0173177288) | 870 | 76 | 74 / 74 | 0 / 0 | 359 / 16 | 0 | `bin/marked.js` |
| [microsoft/playwright](https://github.com/microsoft/playwright/tree/4053412eb8b07dcc41d417643a90677a46a284c0) | 2,512 | 5,397 | 3,535 / 3,535 | 3 / 9 | 4,903 / 111 | 1 | `packages/playwright/src/index.ts` |
| [mobxjs/mobx](https://github.com/mobxjs/mobx/tree/2f18fc80e1e08c16188a7ff26981d7334bdc404a) | 317 | 374 | 276 / 276 | 1 / 2 | 643 / 11 | 0 | `packages/mobx/src/mobx.ts` |
| [pallets/click](https://github.com/pallets/click/tree/fb0a8e1a6283e5267478120a6cc0a01909fff3b0) | 212 | 68 | — | 0 / 0 | 62 / 15 | 0 | `src/click/__init__.py` |
| [pallets/flask](https://github.com/pallets/flask/tree/49943b5a94413a530761350f04e896f76e8d620e) | 139 | 117 | — | 0 / 0 | 130 / 10 | 0 | `src/flask/__init__.py` |
| [pillarjs/router](https://github.com/pillarjs/router/tree/d4f4d863778a4db895b71c55aa8c26d45f61cf03) | 47 | 54 | 18 / 18 | 0 / 0 | 178 / 2 | 0 | `index.js` |
| [pinojs/pino](https://github.com/pinojs/pino/tree/1cb7c3aeab6883cfa5b7ecdfc1cff6ecd590da40) | 188 | 212 | 59 / 59 | 1 / 0 | 257 / 5 | 0 | `pino.js` |
| [pmndrs/zustand](https://github.com/pmndrs/zustand/tree/e76346b36c1e29e4de747996748fda3b22cda6d9) | 83 | 69 | 36 / 36 | 0 / 0 | 371 / 5 | 0 | `src/index.ts` |
| [pnpm/pnpm](https://github.com/pnpm/pnpm/tree/4df684fec29babbc55a51d3152eb7f78e89b4b75) | 7,515 | 1,051 | 178 / 178 | 0 / 0 | 1,216 / 270 | 0 | `pnpm/npm/get-pnpm/src/index.ts` |
| [postcss/postcss](https://github.com/postcss/postcss/tree/2c8e194db9fd429053ea3951e72c00eaba74df0b) | 109 | 210 | 14 / 14 | 0 / 0 | 440 / 5 | 0 | `lib/postcss.js` |
| [preactjs/preact](https://github.com/preactjs/preact/tree/de320a8d1ddda6a1b67713479366f9d66c236ff9) | 294 | 309 | 226 / 226 | 0 / 0 | 719 / 16 | 0 | `src/index.js` |
| [prettier/prettier](https://github.com/prettier/prettier/tree/021c034ef15a1e82e58c300de127ba00a1f60565) *Partial* | 7,367 | 2,205 | 2,040 / 2,171 | 1,705 / 1 | 2,049 / 165 | 1 | `src/index.cjs` |
| [psf/requests](https://github.com/psf/requests/tree/76dfda3dbbe33933fa68700320ad889a3b97aa6a) | 67 | 82 | — | 0 / 0 | 62 / 5 | 0 | `src/requests/__init__.py` |
| [react-hook-form/react-hook-form](https://github.com/react-hook-form/react-hook-form/tree/6b1712d6d247be20d2bb2662512dbc1f0cf937be) | 493 | 1,055 | 984 / 984 | 0 / 0 | 1,282 / 19 | 0 | `src/index.ts` |
| [reduxjs/redux](https://github.com/reduxjs/redux/tree/82edd722b27385c2a42713d4ce4b30c8cf512b5b) | 304 | 581 | 159 / 159 | 0 / 0 | 263 / 17 | 0 | `src/index.ts` |
| [remix-run/history](https://github.com/remix-run/history/tree/3e9dab413f4eda8d6bce565388c5ddb7aeff9f7e) | 58 | 81 | 61 / 61 | 0 / 0 | 120 / 2 | 0 | `packages/history/index.ts` |
| [remix-run/react-router](https://github.com/remix-run/react-router/tree/0cdfce8f8ce17b8cacf7fdc5ce1cdb09d16237ea) | 1,233 | 1,647 | 1,531 / 1,531 | 0 / 0 | 1,790 / 40 | 0 | `packages/react-router/index.ts` |
| [rollup/rollup](https://github.com/rollup/rollup/tree/ac5581e14b14487d07605cd0dcc569d5eeb6078f) *Partial* | 8,810 | 5,066 | 4,476 / 4,476 | 15 / 3 | 3,586 / 303 | 0 | `src/browser-entry.ts` |
| [sindresorhus/got](https://github.com/sindresorhus/got/tree/4167819633e1f340d1279e35a9996676dcbbc35f) | 214 | 663 | 546 / 546 | 0 / 0 | 900 / 10 | 0 | `source/index.ts` |
| [sindresorhus/p-limit](https://github.com/sindresorhus/p-limit/tree/a8a6fbec4e0e866d6d779b10889bb4f5567e70eb) | 11 | 5 | 1 / 1 | 0 / 0 | 97 / 2 | 0 | `index.js` |
| [socketio/socket.io](https://github.com/socketio/socket.io/tree/14be6b2215da7c359cc3fd4cd7d5b8e0d1850f6f) | 703 | 403 | 321 / 321 | 0 / 0 | 1,062 / 34 | 0 | `packages/socket.io/lib/index.ts` |
| [solidjs/solid](https://github.com/solidjs/solid/tree/a2fe3354b36b78af006079b3ae73430e0493f3d7) *Partial* | 3,625 | 3,638 | 2,909 / 2,909 | 15 / 5 | 4,676 / 134 | 0 | `packages/solid/src/index.ts` |
| [sveltejs/kit](https://github.com/sveltejs/kit/tree/7fdeddd2283edc46067fc08b8576da2182dee0c4) | 3,166 | 1,458 | 935 / 935 | 0 / 0 | 1,765 / 156 | 0 | `packages/kit/src/exports/index.js` |
| [sveltejs/svelte](https://github.com/sveltejs/svelte/tree/2185d00b751f361ddbd42311bad75888785100e1) *Partial* | 7,520 | 5,447 | 4,264 / 4,264 | 1 / 0 | 1,840 / 142 | 0 | `packages/svelte/src/index-client.js` |
| [tailwindlabs/tailwindcss](https://github.com/tailwindlabs/tailwindcss/tree/4a74dde2ee972de7f58548ac6f8b626ffc19f002) | 532 | 854 | 793 / 794 | 0 / 2 | 1,150 / 34 | 0 | `packages/tailwindcss/src/index.ts` |
| [TanStack/query](https://github.com/TanStack/query/tree/93928f33f3047c897f295c2e27b0354ed6aeec9f) | 5,227 | 7,880 | 2,479 / 2,479 | 0 / 0 | 3,203 / 242 | 0 | `packages/query-core/src/index.ts` |
| [tj/commander.js](https://github.com/tj/commander.js/tree/6d7d1143f1a681dae2116f216cf255212a6208f8) | 197 | 219 | 138 / 138 | 0 / 0 | 262 / 5 | 0 | `index.js` |
| [trpc/trpc](https://github.com/trpc/trpc/tree/cc244082da130563811707d8d3bd0bbfef1c99dd) | 1,743 | 3,390 | 1,657 / 1,657 | 0 / 0 | 1,742 / 50 | 0 | `packages/react-query/src/index.ts` |
| [vercel/swr](https://github.com/vercel/swr/tree/8148ef012fd5b317d1e8ec2da4b2ca0673f63c0f) | 335 | 282 | 237 / 237 | 0 / 0 | 395 / 10 | 0 | `src/index/index.ts` |
| [vitejs/vite](https://github.com/vitejs/vite/tree/e89f649086e1fe3b5a8fa73185bffafdae01ed41) | 2,711 | 2,448 | 1,886 / 1,887 | 2 / 0 | 1,790 / 99 | 0 | `packages/vite/src/node/index.ts` |
| [vitest-dev/vitest](https://github.com/vitest-dev/vitest/tree/eb03e649296d7eb08716bb824542d7056e13d74d) | 3,208 | 2,975 | 2,699 / 2,701 | 3 / 0 | 3,889 / 155 | 0 | `packages/vitest/src/public/index.ts` |
| [vuejs/pinia](https://github.com/vuejs/pinia/tree/f2077c78fa8825cb8a6e2e433c25783aedb91395) | 304 | 343 | 112 / 112 | 0 / 0 | 266 / 11 | 0 | `packages/pinia/src/index.ts` |
| [webpack/webpack](https://github.com/webpack/webpack/tree/e3b7ff380801a2b22f58df3bd634f0010b3e6da7) *Partial* | 12,000 | 10,508 | 8,534 / 8,560 | 61 / 1,046 | 7,106 / 872 | 2 | `lib/index.js` |
