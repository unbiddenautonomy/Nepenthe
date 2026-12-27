# Portfolio site

One set of project files, two modes. The website is the default. The House comes later under `/house` and reads the same files.

## Run it

Needs Node 22.23 or newer.

```sh
npm install
npm run copies      # builds SlipStream from its pinned commit into /play/slipstream/
npm run rooms       # builds the rooms in packages/ into /play/
npm run build       # checks the files, builds the pages, checks the budgets
npm run preview     # http://localhost:4300
npm test            # the data files, messages, guide and enquiry rules
npm run acceptance  # drives the built site in a browser, with Rangrez running on this machine
```

To open Rangrez locally, prepare it with `node scripts/deploy-demos.ts --prepare`, run `npx wrangler dev --config .scratch/rangrez/wrangler.jsonc --port 4311`, and build with `COPY_RANGREZ=http://localhost:4311/`.

## Add a project

Add `rooms/<id>.yaml` and `posters/<poster>`. Nothing else. `src/lib/schema.ts` holds every field; the build stops on a mistake and names the file. `featured` sets its place in the slider, `skills` puts it in the skills grid, and `blank: true` draws a cover until there is a real poster.

| File | Holds |
| --- | --- |
| `rooms/` | One file per project, read by both modes |
| `src/styles/tokens.css` | The approved look's colours, day and night, and the seven accents. `npm test` checks the contrast of small text |
| `paint.yaml` | The House's colour chart. Text contrast is checked at every build |
| `themes.yaml`, `floors.yaml` | The site's sections, and the House's floors |
| `office.md`, `answers.yaml` | The words on Home and `/with-me`, and the guide's written answers |
| `site.yaml` | Name, the House switch, the Cloudflare account name |

## The look

Approved on 24 Dec 2026. `src/styles/lab.css` holds it. `src/client/wall.ts` draws the wall from the page's own layout, `instruments.ts` moves the dividers, and `portal.ts` opens a project over the page and changes the address. The name on Home is plain text in a block of fixed height, ready for a graphic. Page transitions stay solid: nothing fades, and the rings share one canvas.

## Rules

- The eight project repositories are read at a pinned commit and never written to. Project source stays in `.scratch` and is never committed.
- `overlays/<id>/wrangler.json` may change a copy's settings. A project's own code is never patched here.
- Every page reads, links and sends a note with scripting off. Nothing shown links to source code.
- The project file and the frame messages are only ever added to.

## Go live

1. Set `workers_dev` in `site.yaml` to the new account's workers.dev name.
2. Add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as Actions secrets. A push to `main` then deploys. The deploy stops if the key opens any other account.
3. Set the desk password: `npx wrangler secret put DESK_KEY`. Notes are read at `/desk`; until the password exists that page does not.

A note is stored but nobody is notified yet. That needs a decision on how.
