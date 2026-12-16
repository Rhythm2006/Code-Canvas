# Measuring local dependency resolution

The graph scanner parses JS and TS with Babel. This check independently parses the same files with TypeScript 5.7.3 and resolves their imports using the TypeScript API. Run it on Node 24 after installing Code Canvas dependencies. Use clean, separate checkouts of the two fixtures. The benchmark does not need their dependencies or build outputs.

```sh
git clone --depth 1 --branch v1.7.9 https://github.com/axios/axios.git ../axios-fixture
git clone --depth 1 --branch v3.5.13 https://github.com/vuejs/core.git ../vue-fixture
npm run benchmark:resolution -- ../axios-fixture ../vue-fixture --details
```

The script checks both commit IDs and the expected reference counts. Omit `--details` to print only the totals. It exits unsuccessfully for recall or precision below 99%, cross-package recall below 98%, incorrect statement locations or type-only flags, a truncated scan, changed warm links, or a warm scan that reparses scripts.

## Phase 5 results

| Sample | Previous matches | Current matches | Expected |
| --- | ---: | ---: | ---: |
| Axios v1.7.9 | 142 | 142 | 142 |
| Vue Core v3.5.13 | 909 | 1,162 | 1,162 |
| Vue links between packages | 2 | 255 | 255 |

The last row is a subset of Vue. The previous scanner came from `fc097cb`. Neither sample had extra file pairs. All current statement start-line sets and explicit type-only classifications matched. The warm scans reused the script cache.

## Scope and interpretation

- Axios covers the root `index.js` and JavaScript files under `lib` (62 files), using Node10 resolution and allowJs.
- Vue covers TypeScript and TSX under `packages/*/src` (230 files), excluding declaration files. It uses Bundler resolution with the repository’s path mappings.
- Each directed source and target pair counts once. Both endpoints must fall inside the sample. The reference includes ES imports and re-exports with a static module string. It excludes self-links, runtime import expressions, require calls and external dependencies.
- A pair is type-only when every matching statement explicitly imports or exports only types. Type-only matches count here because they are navigable in Files. They do not participate in change impact or cycles.
- Recall is the share of expected pairs found. Precision is the share of reported pairs confirmed. This measures static file connections on these revisions. Runtime control flow, generated files, model answers and onboarding need separate checks.

For a synthetic scan and layout timing test, run `node scripts/benchmark-graph.mjs`.
