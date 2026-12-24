# Themes

One folder is one theme. A new folder with a `theme.ts` appears in the switch by itself, and removing it takes it out again. A theme is only looks: it can't reach a rule, a position or a bot.

| In the folder | Holds |
| --- | --- |
| `theme.ts` | Colours, materials, light and sound. `types.ts` explains every field |
| `textures/` | `<name>.webp` for laptops and `<name>.small.webp` for phones |
| `pieces/` | Finished models, one `.glb` for each piece. Optional |
| `pieces/phone/` | Lighter copies of the same models. Optional |

## Swap in finished pieces

Put the file in the theme's `pieces` folder. A piece without a file keeps its plain shape from `stand-in/`, so a set can arrive one piece at a time.

- **Name:** `king`, `queen`, `rook`, `bishop`, `knight`, `pawn`, `man`, `crown`, `checker` or `die`, ending in `.glb`.
- **Size:** one square is 1 unit. The base is centred, sits at height 0 and is at most 0.8 wide. A die is centred on its middle.
- **Facing:** a knight faces away from its own player.
- **Material:** name it `body`. A second one called `trim` is optional. The theme supplies both, so a model needs no pictures.
- **Detail:** at most 6,000 triangles, or 1,500 in `phone/`.
- **Weight:** a whole theme is at most 1.5 MB for a laptop and 600 KB for a phone.

`npm test -w packages/board-games` checks all of this and names the file that breaks a rule.

The pictures were drawn by `scripts/make-textures.ts`. No outside picture is used.
