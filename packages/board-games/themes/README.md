# Themes

One folder is one theme. A new folder with a `theme.ts` appears in the switch by itself, and removing it takes it out again. A theme is only looks: it can't reach a rule, a position or a bot. `house-set/` is the one folder that isn't a theme: it holds the pieces that every theme uses until it brings its own.

| In the folder | Holds |
| --- | --- |
| `theme.ts` | Colours, materials, light and sound. `types.ts` explains every field |
| `textures/` | `<name>.webp` for laptops and `<name>.small.webp` for phones |
| `flat/` | The pieces for the flat board, one sheet of pictures for each side, drawn from the models |
| `pieces/` | The theme's own models, one `.glb` for each piece. Optional |
| `pieces/phone/` | Lighter copies of the same models. Optional |

## Swap in finished pieces

Put the file in the theme's `pieces` folder. A piece without a file keeps the one from `house-set/`, so a set can arrive one piece at a time. Then run `npm run portraits -w packages/board-games` to draw the flat board's pictures again.

- **Name:** `king`, `queen`, `rook`, `bishop`, `knight`, `pawn`, `man`, `crown`, `checker` or `die`, ending in `.glb`.
- **Size:** one square is 1 unit. The base is centred, sits at height 0 and is at most 0.8 wide. A die is centred on its middle.
- **Facing:** a knight faces away from its own player, towards minus z.
- **Material:** name it `body`. A second one called `trim` is optional: the gold ring on a stone piece, or the crown on a checker. The theme supplies both, so a model needs no pictures.
- **Shade:** vertex colours, when there are any, say how open each point is to the room, from 0 to 1.
- **Detail:** at most 12,000 triangles, or 4,000 in `phone/`.
- **Weight:** a whole theme, with the pieces it uses, is at most 1.5 MB for a laptop and 600 KB for a phone.

`npm test -w packages/board-games` checks all of this and names the file that breaks a rule.

## Offer more than one stone

`stones` in `theme.ts` lists other materials for the dark side. The page then shows a row of them under the switch, keeps the choice, and puts it in a shared link as `stone=`. The first one is where the theme starts. A visitor loads only the one they picked.

## Where the files come from

Nothing here was taken from elsewhere. Each script takes a name after `--` to draw only that part.

| Command, with `-w packages/board-games` | Makes |
| --- | --- |
| `npm run textures` | The stone and wood in `textures/` |
| `npm run pieces` | The models in `house-set/`, sculpted by `scripts/sculpt/` |
| `npm run portraits` | The sheets in `flat/`, photographed from the models in the theme's own light |
