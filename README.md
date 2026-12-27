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

`REVIEW=1 npm run build` also puts projects still being built on the first screen, marked as such.

## Add a project

Add `rooms/<id>.yaml` and `posters/<poster>`. Nothing else. `src/lib/schema.ts` holds every field; the build stops on a mistake and names the file. A `featured` number and a `loop` put it on the first screen.

| File | Holds |
| --- | --- |
| `rooms/` | One file per project, read by both modes |
| `paint.yaml` | The colour chart. Text contrast is checked at every build |
| `themes.yaml`, `floors.yaml` | The site's sections, and the House's floors |
| `office.md`, `brief.yaml`, `answers.yaml` | The offers, the choices in the brief, the guide's written answers |
| `site.yaml` | Name, trade line, the House switch, the Cloudflare account name |

## Rules

- The eight project repositories are read at a pinned commit and never written to. Project source stays in `.scratch` and is never committed.
- `overlays/<id>/wrangler.json` may change a copy's settings. A project's own code is never patched here.
- Every page reads, links and sends a brief with scripting off. Nothing shown links to source code.
- The project file and the frame messages are only ever added to.

## Go live

1. Set `workers_dev` in `site.yaml` to the new account's workers.dev name.
2. Add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as Actions secrets. A push to `main` then deploys. The deploy stops if the key opens any other account.
3. Set the desk password: `npx wrangler secret put DESK_KEY`. Briefs are read at `/desk`; until the password exists that page does not.

A brief is stored but nobody is notified yet. That needs a decision on how.
