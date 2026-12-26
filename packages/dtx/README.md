# DTX

The trading desk. So far it holds the simulated market behind its two contracts, the desk's frame with its first working panes, and the proof tasks.

| Command | Does |
| --- | --- |
| `npm run dev` | Serves the desk at `/`, the laptop look test at `/proofs/trade.html`, the phone look test at `/proofs/pocket.html` and the chart test at `/proofs/chart.html` |
| `npm run build` | Checks who imports what and the types, and builds the pages |
| `npm test` | The charges, the margin, every refusal, order states, the feed and the messages between them, layouts through 500 moves, and the command line's grammar |
| `npm run desk-test` | Runs the market in a browser's worker, and trades on it. `-- firefox` and `-- webkit` pick another engine |
| `npm run shell-test` | Drives the desk's frame on the live market: the mark on every name, dragging, links, undo, the command line, and six screen sizes. `-- firefox` and `-- webkit` pick another engine |
| `npm run chart-test` | Drives the chart test in Chromium: an order dragged by its line, a drawing through four intervals, thirty sessions of minutes |
| `npm run pocket-test` | Drives the phone screens in Chromium, or in WebKit with `-- webkit`, at 360, 390 and 430 pixels: nothing sideways, 44 px targets, a lens that moves no candle, and an order dragged, slid and sent |
| `npm run one-file` | Folds a page of `proofs` into one HTML file: `-- proofs/pocket.html out.html` |

- `src/contract` is all a screen may know of a market and a broker: what it can ask, and what it hears. It is plain data and imports nothing. The broker is a paper one, and the type has no other value.
- `src/market` fills both contracts in from `@nepenthe/market-core`, in a worker. The build stops when a screen imports either of them. `openSimulated` in `src/open.ts` starts the worker and gives a window its desk.
- Each frame is one message with everything that changed at one moment, so a fill reaches the blotter with the trade that made it.
- The account is worked out from its fills alone. Every refusal carries the name of its rule and a sentence with the numbers.
- `src/desk` is how the desk thinks, with no screen in it: the layout tree, workspaces, functions, keys, the command line, undo, and what is kept between visits.
- `src/shell` is the frame: the strip, the workspace keys, the floor the panes stand on, links, peek and the table face. A pane is laid on the floor by its box, so moving one never makes its chart again.
- `src/panes` holds the panes, by the code that opens each. A new one is added to `index.tsx`, to `KINDS` in `src/desk/spaces.ts`, and loses its `later` in `src/desk/functions.ts`.
- `src/ui/mark.ts` alone decides whether a name wears ™. The feed's `simulated` flag is all it reads, and `shell-test` looks at every word on the page and on the canvas.
- `src/chart` puts orders, drawings, headlines, a footprint and Renko bricks on Lightweight Charts, whose licence asks for the TradingView logo that stays on every chart.
- `src/ui` holds the panes, chips and figures every screen uses. `look` holds their styles.
- `look/tokens.css` is a copy of the approved look. The site's own copy replaces it once that is on main.
- `proofs` holds the browser tests and the proof tasks. The prices of the look tests are made up, and those go when the real screens stand.
