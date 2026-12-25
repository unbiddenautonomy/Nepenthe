# Newsroom

The words of the newsroom: the wire's lines, and the two readers that judge a visitor's headline. The market they move is `@nepenthe/market-core`.

The lines and the training headlines still speak of six rooms in a house. Real companies replace them when the desk's wire is written, and the reader is trained again then.

| Folder | Holds |
| --- | --- |
| `wire/` | The lines the wire prints, each with its own label |
| `reader/` | The word list, the trained reader and its files, room matching, novelty |
| `data/headlines/` | 1,500 training headlines, 240 plain and 60 hard ones held back, all written for this project |
| `tools/` | Training and scoring, run on a laptop |

| Command | Does |
| --- | --- |
| `npm run train-reader` | Embeds the training set and fits the head, about a minute. The first run downloads the model |
| `npm run eval-reader` | Scores both readers on the held-back sets and writes `reader/bench.json` |

- The held-back sets are for scoring only. Choices are made by cross-checking inside the training set.
- A change of model, revision or training headline fails the tests until both reader tools have run.
- When you bundle `reader/worker.ts`, swap `onnxruntime-web/webgpu` for `onnxruntime-web/wasm`, with the conditions `onnxruntime-web-use-extern-wasm` and `browser`. That build is half the size, and one short line does not need a graphics card.
- A visitor's words are read on their device, and no request carries them.
- Licences: the model all-MiniLM-L6-v2 and Transformers.js are Apache 2.0, and ONNX Runtime is MIT.
