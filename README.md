# plAIground

One set of project files, two modes. The website is the default. The House comes later under `/house` and reads the same files.

## Run it

Needs Node 22.23 or newer.

```sh
npm install
npm run copies      # builds SlipStream from its pinned commit into /play/slipstream/
npm run rooms       # builds the rooms in packages/ into /play/
npm run build       # checks the files, builds the pages, checks the budgets
npm run preview     # http://localhost:4300
npm test            # the data files, words, messages, guide and note rules
npm run acceptance  # drives the built site in a browser, with Rangrez running on this machine
```

To open Rangrez locally, prepare it with `node scripts/deploy-demos.ts --prepare`, run `npx wrangler dev --config .scratch/rangrez/wrangler.jsonc --port 4311`, and build with `COPY_RANGREZ=http://localhost:4311/`.

## Add a project

Add `rooms/<id>.yaml` and `posters/<poster>`. Nothing else. `src/lib/schema.ts` holds every field; the build stops on a mistake and names the file. `featured` sets its place in the slider, `theme` puts it in a section, `skills` puts it in the grid when the grid goes by skill, and `blank: true` draws a cover until there is a real poster.

| File | Holds |
| --- | --- |
| `rooms/` | One file per project, read by both modes |
| `src/styles/tokens.css` | The approved look's colours, day and night, and the seven accents, four of them pastels. A new one also needs its dot in `Page.astro`. `npm test` checks the contrast of small text |
| `paint.yaml` | The House's colour chart. Text contrast is checked at every build |
| `themes.yaml`, `floors.yaml` | The site's sections, and the House's floors |
| `words/` | Every word about the site itself, and its switches. One file is on at a time |
| `site.yaml` | Which words file is on, the House switch, the Cloudflare account name |

## The words

`words:` in `site.yaml` names the file in `words/` that the whole site speaks with. Change that one line and build, and the name, headings, buttons, titles, form messages, droid, grid and pages all change. Change it back and the build is the same as before, file for file.

- `words/plaiground.yaml` is on. The personal version, `nachiket.yaml`, has the same keys. It is kept out of this repository while the repository is public, so `.gitignore` leaves it out. To try it from another folder: `WORDS=nachiket WORDS_DIR=<folder> npm run build`.
- `{thing}`, `{things}`, `{Thing}`, `{Things}` and `{name}` are filled in from the file itself. Never type "app" or "project" into a template: read `data.words.thing`.
- `grid.by: section` lists `themes.yaml`, named by `grid.names`. `grid.by: skill` lists the `skills` in the project files.
- `settings.pages.with_me: false` means no such page, and no link to one.
- `scripts/check-words.ts` reads everything the build made. It stops on a personal name while the voice is `we`, on a link to a page that is off, on "project" when the file says something else, and on a name in other capitals.
- `WORDS=other WORDS_DIR=tests/words npm run acceptance` drives the site with every switch the other way round.

## The look

Approved on 24 Dec 2026. `src/styles/lab.css` holds it. `src/client/wall.ts` draws the wall from the page's own layout, and `portal.ts` opens a project over the page and changes the address. The name on Home sits in a block of fixed height, ready for a graphic. Page transitions stay solid: nothing fades, and the rings share one canvas.

`<Gap gadget="…" />` puts a gadget between two sections: `tube`, `dash`, `ink`, `belt` or `arm`. Each is one file in `src/client/gadgets/`, runs only while it is on screen, and stands still when motion is unwanted. `light.ts` in the same folder acts out the word being typed beside the title. The belt is made from the project files, so a new project rides along at once.

- `src/lib/icons.ts` holds an icon for each project. One without an icon shows its first letter. `also` in a project file lists other words for it, which search and the glass that reads handwriting both use.
- `src/client/gadgets/reader.js` reads the handwriting. It follows the pen: it gets the strokes in the order they were drawn and reads all of them again after every stroke, so a late dot or cross changes the letter it belongs to. It reads joined-up writing too: it names the letters along a stroke, and says which part of the stroke belongs to which. A doubtful line gets a second look at other sizes and slants. It knows no words and corrects no spelling. The word "cowboy" that the ghost hand writes is from PluColl. It learned from UJI Pen Characters v2 (Prat, Castro, Llorens, Marzal and Vilar, 2008), Pendigits (Alpaydin and Alimoglu, 1998) and PluColl (Schomaker, 1994), all [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and changed for training, from Omniglot (Lake, Salakhutdinov and Tenenbaum, 2015, MIT), and from the open Hershey and EMS pen fonts.
- `fonts/mark.woff2` holds the ten letters of "plAIground" and nothing else: Inter at 650, with a foot on the l and an I shaped like a doll. `Name.astro` lays a robot eye over its head. Any other name is set in plain Inter.
- `src/client/gadgets/reader.js` is a trained network and the code that runs it, in a worker. It has no word list and corrects nothing. It is made outside this repository, so it is not edited by hand. `reader.wat` is the source of the small WebAssembly loop inside it.

## Board games

Chess, checkers and backgammon live in this repository and need no server. The page is at `/play/board-games/`.

| Folder | Holds |
| --- | --- |
| `packages/board-core` | Rules, search, saved backgammon players, seeded dice and the link format. No screen |
| `packages/board-games` | The page. `themes/README.md` says how to add a look or swap in finished pieces |
| `tools/train-backgammon` | The programs that trained the backgammon players, and their results |

```sh
npm run dev -w packages/board-games              # the page alone, while working on it
npm test -w packages/board-core -w packages/board-games  # rules, move counts, 10,000 random games of each, theme folders
npm run check -w packages/board-games            # plays the built page in a browser; BROWSER=firefox or webkit
node packages/board-games/checks/live.ts         # plays three whole games on the site that is online
node packages/board-core/scripts/levels.ts       # plays each level against the one below it, about an hour
node tools/train-backgammon/train.ts             # trains the first three backgammon players again
# master.cpp and seer.cpp in the same folder train the two strongest; their first lines say how
```

`?game=` picks the table, `?theme=` the material, `?stone=` the precious stone, and `?lift=1` replays a stored game with no bot. A shared link holds the game after the `#`. Raise `RULES` in `packages/board-core/src/link.ts` when a rule, a move order or a random stream changes, so that an old link says so.

## Rules

- The eight project repositories are read at a pinned commit and never written to. Project source stays in `.scratch` and is never committed.
- `overlays/<id>/wrangler.json` may change a copy's settings. A project's own code is never patched here.
- Every page reads, links and sends a note with scripting off. Nothing shown links to source code.
- The project file and the frame messages are only ever added to.

## Go live

1. Add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as Actions secrets. The key needs Workers Scripts (edit), D1 (edit), Workers KV Storage (edit) and Account Settings (read). The first deploy makes the graded forecast's store, and its daily job fills it. `DESK_KEY` is optional: it is the password for `/desk`, where notes are read. Until it exists that page does not.
2. Push to `main`, or run the Site workflow. Its "Check the account" step says which workers.dev name the key opens, and deploys nothing yet.
3. Set `workers_dev` in `site.yaml` to that name. Visitors see it in every address, so the build refuses one with a personal name in it, unless `address_shows` names it too: that lets it through in the workers.dev address and nowhere else. The graded forecast's daily job reads the address from there too, and asks the site what its visitors bet.

From then on every push to `main` deploys, and the deploy stops if the key opens any other account. It also stops if the account already holds a Worker, a store or a database with one of this site's names that this repository did not make: ours carry the mark `MADE_BY`, and a demo copy is called `plaiground-<id>`, never the project's own name. `scripts/check-live.ts` then asks the real address for every page and file, the note form and the desk, and `scripts/visit-live.ts` opens every page and app there in a browser, on a laptop and a phone size.

Search engines and shared links are given whole addresses only. They come from `workers_dev`, or from `address` once there is a domain, and until one is set the pages carry none. `scripts/cards.ts` draws the picture for each shared link. After going live, add the site to Google Search Console and hand it `/sitemap.xml`.

A note is stored but nobody is notified yet. That needs a decision on how.
