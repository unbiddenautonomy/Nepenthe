# DTX

The trading desk. So far it holds the simulated market behind its two contracts, the desk's frame with its first working panes, and the proof tasks.

| Command | Does |
| --- | --- |
| `npm run dev` | Serves the desk at `/`, the laptop look test at `/proofs/trade.html` and the chart test at `/proofs/chart.html` |
| `npm run build` | Checks who imports what and the types, and builds the pages |
| `npm test` | The charges, the margin, every refusal, order states, the feed and the messages between them, layouts through 500 moves, the command line's grammar, the three pressure readings, the tape in short, the lists, thirty studies against two published libraries, the vital signs and the scorecard against counts by hand, and the X-ray of every scene |
| `npm run desk-test` | Runs the market in a browser's worker, and trades on it. `-- firefox` and `-- webkit` pick another engine |
| `npm run shell-test` | Drives the desk's frame on the live market: the mark on every name, dragging, links, undo, the command line, lists and their order, depth inside a row, pressure, the tape at speed, how soon a key shows, and five screen sizes from a tablet up. `-- firefox` and `-- webkit` pick another engine |
| `npm run graph-test` | Drives the desk's own chart with the market held still: a lens that moves no candle, studies, seven ways to draw the bars, ten intervals, eight drawing tools, orders on their lines, the vital signs, and the phone's chart. `-- firefox` and `-- webkit` pick another engine, and a part's name after it runs that part |
| `npm run chart-test` | Drives the chart test in Chromium: an order dragged by its line, a drawing through four intervals, thirty sessions of minutes |
| `npm run pocket-test` | Drives the phone's desk on the live market in Chromium, or in WebKit with `-- webkit`, at 360, 390 and 430 pixels and on its side: nothing sideways, 44 px targets, and a name found, read, bought with a slide and sold |
| `npm run scene-test` | Plays each scene with the same orders here and in the page, which must come to the same score, and then plays as a visitor would on a laptop and a phone. `-- firefox` and `-- webkit` pick another engine |
| `npm run debrief-test` | Trades a scene and a day of free play to an end, and reads what comes after: the three questions, the X-ray, the scorecard, another day, and all of it on a phone. `-- firefox` and `-- webkit` pick another engine |
| `npm run first-test` | Arrives as a new visitor on a laptop and a phone, and times a first trade at a reader’s pace, which has 20 seconds from the moment the page is asked for. It also opens the three doors, does every stop of the tour by hand, and sees that no hint comes twice. `-- firefox` and `-- webkit` pick another engine |
| `npm run thumb-test` | Plays the first scene to its debrief on a phone with touches alone, each at the nearest point of its thing, and measures how far a right thumb had to go for it. `-- webkit` picks another engine |
| `npm run scenes` | Plays every day of every scene with a few simple traders, to see what its medals ask for. `-- the-opening-drive 2 --quick` picks a scene, a day, and its named companies alone |
| `npm run one-file` | Folds a page of `proofs` into one HTML file: `-- proofs/trade.html out.html` |

- `src/contract` is all a screen may know of a market and a broker: what it can ask, and what it hears. It is plain data and imports nothing. The broker is a paper one, and the type has no other value.
- `src/market` fills both contracts in from `@nepenthe/market-core`, in a worker. The build stops when a screen imports either of them. `openSimulated` in `src/open.ts` starts the worker and gives a window its desk.
- Each frame is one message with everything that changed at one moment, so a fill reaches the blotter with the trade that made it.
- The account is worked out from its fills alone. Every refusal carries the name of its rule and a sentence with the numbers.
- `src/desk` is how the desk thinks, with no screen in it: the layout tree, workspaces, functions, keys, the command line, undo, and what is kept between visits.
- `src/shell` is the frame: the strip, the workspace keys, the floor the panes stand on, links, peek and the table face. A pane is laid on the floor by its box, so moving one never makes its chart again.
- `src/pocket` is the desk on a phone, under 600 pixels wide or lying on its side: a time bar, four tabs and Trade, a deck of pages for one name, and sheets that rise. It uses the same shell, panes and ticket. A pane that asks the desk to open something is taken to the screen with that job.
- `src/panes` holds the panes, by the code that opens each. A new one is added to `index.tsx`, to `KINDS` in `src/desk/spaces.ts`, and loses its `later` in `src/desk/functions.ts`.
- `src/ui/mark.ts` alone decides whether a name wears ™. The feed's `simulated` flag is all it reads, and `shell-test` looks at every word on the page and on the canvas.
- `src/chart` puts orders, drawings, headlines, a footprint and Renko bricks on Lightweight Charts, whose licence asks for the TradingView logo that stays on every chart.
- `src/chart/view.ts` is one chart, `src/chart/board.ts` what a hand draws on it, and `src/chart/level.ts` an order on its price. A lens changes the studies and never moves a candle, so everything over the candles leaves their scale alone, and what is under them has the same height for one study as for two.
- `src/market/scenes` holds the scenes, each a file: the hours it runs, what it asks, and the days it is dealt from with their staged news, medals and what was really going on. `scene.ts` reads one and refuses it with a reason when it cannot be played. The page is sent the brief when it opens and the rest only when it is over.
- `src/market/xray.ts` keeps the truth of a day, with `guesses.ts` for the questions before it. Nothing of it leaves the worker before the session has ended: the build stops when any other file imports it, and the desk refuses the question. It plays the day again without the visitor to tell what their own orders did. It also names what no price shows on the day: each institution’s large order and its plan, the walls that were never meant, the stops that were hit, and a rare event if there was one.
- `src/desk/cues.ts` reads the seven outside causes and the results around a session, `src/panes/cues.tsx` shows them as the pane `GLOB`, and a phone opens the same from the first line of Markets. The feed tells them no finer than they are shown, so a change that nobody could see is never sent.
- `src/after` is what follows a session: the review with its three steps, the X-ray and the scorecard. `src/shell/debrief.tsx` puts them over the desk, and `src/panes/after.tsx` makes panes of them. `src/desk/score.ts` works the scorecard out from the account and the tape alone, so it serves a real feed too.
- `src/desk/first.ts` decides which hint would help a visitor now, and where a note stands beside its thing. `src/shell/first.tsx` is the card at the door, the notes and the tour, and each frame words its own: `src/shell/first-laptop.tsx` in keys, `src/pocket/first.tsx` in presses. Browser tests about anything else begin with `beenHere`, so that no card stands in their way.
- `src/study` is the studies. Each is a pure function of the bars with a sentence for what it reads. `tests/reference.json` holds what TA-Lib and pandas-ta-classic give for the same bars, and `scripts/reference` says how it was made.
- `src/desk/vitals.ts` is the six vital signs. Each is counted to the last whole minute and ranked against the last thirty days at that same minute.
- `src/ui` holds the panes, chips and figures every screen uses. `look` holds their styles.
- `look/tokens.css` is a copy of the approved look. The site's own copy replaces it once that is on main.
- `proofs` holds the browser tests and the proof tasks. The prices of the laptop look test are made up, and it goes when the ladder stands. The phone look test went when the phone's desk did, and is in the history at `d4a3bf7`.
- `public` holds the icon a phone keeps on its home screen, drawn by `scripts/icon.ts`.
