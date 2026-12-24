# DTX

The screens of the trading desk. So far it holds the second and third proof tasks and the parts they share.

| Command | Does |
| --- | --- |
| `npm run dev` | Serves the look test at `/` and the chart test at `/proofs/chart.html` |
| `npm run build` | Checks the types and builds both pages |
| `npm run chart-test` | Drives the chart test in Chromium: an order dragged by its line, a drawing through four intervals, thirty sessions of minutes |
| `npm run one-file` | Folds the look test into one HTML file |

- `src/chart` puts orders, drawings, headlines, a footprint and Renko bricks on Lightweight Charts, whose licence asks for the TradingView logo that stays on every chart.
- `src/ui` holds the panes, chips and figures every screen uses. `look` holds their styles.
- `look/tokens.css` is a copy of the approved look. The site's own copy replaces it once that is on main.
- `proofs` is for the proof tasks alone. Its prices are made up, and it goes when the real workspace stands.
