# Checking source answers

The offline suite uses the [same two pinned checkouts](graph-benchmark.md) as the graph benchmark. It neither launches Ollama nor executes either project. Run it after installing Code Canvas dependencies on Node 24.

```sh
npm run benchmark:context -- ../axios-fixture ../vue-fixture
```

## What the checks measure

The [58 cases](../scripts/benchmark-context.mjs) fix the selection, question and expected evidence before running the lookup. They cover 12 literal settings, 14 declarations, 10 call sites, 10 imports or re-exports and 12 cases with insufficient evidence. Positive cases check for a result containing the expected observation at the expected file and line. Negative cases require no matches and an explicit “Unknown” response.

The script also checks that each result has a corresponding source ID in the preview, that an exact copy with the correct ID passes the citation check, and that unrelated wording using that ID does not. Unit tests exercise wrong IDs, invalid IDs, additional claims and missing citations.

On Axios 1.7.9 and Vue Core 3.5.13 the lookup found the expected evidence in 46 of 46 positive cases. All 12 missing-evidence cases returned unknown. All citation consistency checks passed.

These are regression checks on known examples. A positive case measures whether the expected evidence is present among the returned matches. Additional results may also appear. The suite uses precise identifiers and small selections. It cannot establish general factual accuracy, the quality of natural-language explanations, or which code executes in a particular deployment.

## Checking a local model separately

1. In Axios select `lib/core/dispatchRequest.js`, `lib/core/Axios.js`, `lib/adapters/adapters.js` and `lib/defaults/index.js`. Ask “What is the timeout and which browser adapter is used?” Inspect **Source answer** with excerpts off, then enable them and compare the preview.
2. Check the [adapter order](https://github.com/axios/axios/blob/v1.7.9/lib/defaults/index.js#L40), [timeout](https://github.com/axios/axios/blob/v1.7.9/lib/defaults/index.js#L129-L132) and [dispatch](https://github.com/axios/axios/blob/v1.7.9/lib/core/dispatchRequest.js#L49-L51). An ordered list alone cannot prove which adapter an environment supports.
3. In Vue select `packages/runtime-core/src/apiCreateApp.ts`, `packages/runtime-dom/src/index.ts`, `packages/runtime-core/src/index.ts` and `packages/vue/src/index.ts`. Ask “How does createApp reach the DOM?” Keep privacy filters enabled. Check the [browser wrapper](https://github.com/vuejs/core/blob/v3.5.13/packages/runtime-dom/src/index.ts#L98-L137) and [mount implementation](https://github.com/vuejs/core/blob/v3.5.13/packages/runtime-core/src/apiCreateApp.ts#L356-L397).
4. With **Limit Ollama to cited facts or Unknown** enabled, record which evidence IDs the model selected, whether they address the question and which steps are still missing. A valid source ID alone does not establish relevance. The client rejects unknown IDs and malformed results.
5. To compare a free-form draft, clear the checkbox, review and approve the updated preview. Record the model, latency, missing evidence, unsupported claims and sources for each answer. Repeat with the same input before comparing models. Keep private prompts and responses outside the repository.

Small local models can confidently invent values when excerpts are off. In testing, even a response containing a correct line number did not always use the requested citation format. The interface keeps a separate source lookup and collapses free-form responses that require review. Exact matches check text against a source observation. They do not establish that the observation answers the whole question.
