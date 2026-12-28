# Swarm school

Thousands of point-and-spring creatures learn to walk on the visitor's own GPU. Nothing is downloaded and nothing is trained beforehand.

| Folder | Holds |
| --- | --- |
| `core` | The world, the brains, the noise, the floors, the links, the drawing rules, the wobble test, the race and the gait numbers, as plain arithmetic. `spec.ts` holds every constant once, and `world.ts` holds what a visitor can change about a creature's life. `sim.ts` is the reference the shaders are tested against |
| `twin` | The same world as an engine on the processor. It records every published number, and it is what a visitor without WebGPU gets, in a thread of its own |
| `gpu` | The same world as an engine on the GPU, in four programs, and a fifth for a creature whose run can end. `constants.ts` writes their constants from `spec.ts`, and `parity.ts` checks them against the twin. `scheduler.ts` shares each frame between the learner and the replay, on either engine. `field.ts` draws the replay from the GPU's own memory |
| `room` | The page. `main.ts` runs it, `stage.ts` picks the GPU or the twin, `editor.ts` is the drawing sheet, `race-view.ts` shows a race, `recording.ts` plays a recorded lesson, `board.ts` shows the Board and makes its runs with `trial.ts`, `gallery.ts` replays the exploits, `panels.ts` fills the Card, the Trace and the Ledger, `solo.ts` follows one creature, `gait.ts` shows how the champion moves, `world.ts` is the panel with the bars and the muscles, and `words.ts` says what a world is called. The look is the site's: `tokens.css` is a copy of the site's own file, `room.css` adds the few colours that only this room needs, and `look.ts` holds every size and timing |
| `board` | `plan.ts` lists every run the Board needs, `records` holds one line for each, `stats.ts` turns runs into numbers, `results.json` is what the page shows, and `rows.ts` says it in sentences. `bars.ts` lists the runs behind the bars, and `bars` holds them. `ledger.json` is what the room has cost |
| `exploits` | Creatures that found a hole in the rules, saved with the rules they broke before the hole was closed |
| `golden` | Where twelve random creatures end an episode, to the bit. A change to the world's arithmetic fails a check |
| `zoo` | The six house creatures, their trained champions and their recorded lessons. The dog, the camel and the kangaroo have bones, joints and a muscle on each side of a leg, and the stool, the tent and the worm are muscle all through. `settled.json` holds the weight that suits each one. `drawn` in `house.ts` keeps the first six drawings, which the Board's runs were made with, and the first dog is still the body every speed is measured on |
| `public` | `setting.json`, which is served beside the page |
| `tests` | Node's test runner. `npm test` |
| `scripts` | `check-rules.ts` stops a clock, unseeded random numbers, or a maths function that devices round differently from entering a run. `check-budgets.ts` stops a page over 70 KB, and a zoo, a Board or a drawing sheet over its own mark |

```sh
npm run dev -w @nepenthe/swarm-school     # the room, at /play/swarm-school/
npm run build -w @nepenthe/swarm-school   # the rules, the types, the page and its size
npm test -w @nepenthe/swarm-school
npm run speed -w @nepenthe/swarm-school             # creature-steps a second for the CPU twin, on one core
npm run learn -w @nepenthe/swarm-school -- --bodies kite --seeds 4   # train swarms on the twin and print a table
npm run floors -w @nepenthe/swarm-school -- --bodies hound  # how a swarm that walks on the flat copes with every other floor
npm run zoo -w @nepenthe/swarm-school -- --kinds animal,lame  # only the lessons with limits
npm run zoo -w @nepenthe/swarm-school              # train the six house creatures again, and store their champions and lessons
npm run board -w @nepenthe/swarm-school            # record the runs of the Board that have no record yet, on every core. Stop it and start it as you like
npm run board -w @nepenthe/swarm-school -- --check 3  # make three recorded runs again and compare
npm run board -w @nepenthe/swarm-school -- --plan bars            # the same for the runs behind the bars
npm run board -w @nepenthe/swarm-school -- --plan bars --settle   # read those runs, and write down the weight that suits each creature
npm run board-results -w @nepenthe/swarm-school    # work out what the page shows from the records
npm run ledger -w @nepenthe/swarm-school -- --repo owner/name  # count the runs, GitHub's minutes and the days of work again, for the Ledger
npm run fuzz -w @nepenthe/swarm-school              # over 10,000 random bodies through the wobble test and the twin, timed
npm run parity -w @nepenthe/swarm-school            # the GPU programs against the twin, on Chromium's software GPU
npm run acceptance -w @nepenthe/swarm-school        # opens the built room as a visitor does, with a software GPU and without WebGPU, draws a creature, and holds every word on the page to the site's contrast mark by day, by night and in all seven accents
npm run bench -w @nepenthe/swarm-school             # build the bench page, to open on a real device
npm run golden -w @nepenthe/swarm-school            # do the twelve creatures still end where they were recorded?
npm run golden -w @nepenthe/swarm-school -- --write # record them again, after a change that raised `edition` in spec.ts
```

A run depends on its settings and its seed alone. The noise for every brain number is a hash of the seed, the generation, the pair and the number's place, so a past generation is rebuilt and never stored.

A visitor draws a body on a grid of 16 by 16 squares. `core/draft.ts` keeps each change inside the rules that every body has to pass, and `core/wobble.ts` drives sixteen copies of the finished body at random for two seconds before it may learn. A body that lives at the speed limit, or that stretches to three times its size, is sent back with its busiest point marked.

`core/gait.ts` measures how a creature moves, by walking its brain once on the twin: its speed for its size, its energy per distance, the jolts to its head, and when each foot is on the ground. A foot is a point that touches the floor when the body stands at rest, so the numbers work for a drawn creature too. They describe a walk and never score it.

A creature's world can be changed while its swarm learns: how fast its energy comes back, how heavy it is, whether a fall ends its run, whether it is shoved, how thick the air is, how much its joints rub, how much grip the floor has, and which of its muscles are weak or slack. The next generation lives in the new world, and the graphs mark the place. As built, none of this costs a creature anything, and every number of the first version comes out to the same bit.

A creature has a store of energy that is enough for 2 body lengths, if it spends 1 for its weight and distance. Its muscles draw on it, and it fills up again all the time: at 1.5 a second, one that spends 1 can walk 1.5 body lengths a second for good. With less than a quarter left its muscles grow weak, and with nothing left they are slack until some has come back. No run ends of it. The air as built takes half of any speed in 0.14 seconds, and what the joints rub is shared out among the springs at a point, because a point with many springs would be shaken apart otherwise.

Every part of a trunk and a neck is braced twice. With single triangles a hard step could turn one inside out for good, and half of the dog's swarm then walked after 40 generations or never, not after 21 to 25. A creature with bones starts in the setting of an animal, and its lessons are recorded there only. A creature that is muscle all through starts in the room as built, and has a lesson of each.

Living like an animal is one of the two settings: energy that comes back at 1.5 a second, a fall that ends the run, thin air, joints that rub, and a weight that suits the creature. The weight was settled by 40 runs for each creature, ten at each of four weights. It is the heaviest at which 8 of 10 swarms learn to walk, or, where no weight does that, the one at which most do. `tests/bars.test.ts` works it out again from the records. Two creatures have no such weight, the dog and the camel, and the room says so. The dog did as well at three weights, so it has the one where a swarm learns soonest: at 12 half of a swarm of 256 walks after 36 generations, the middle of 20 seeds, against 100 and 120 at the two others (`board/ties.json`).

The other stops of the bars were run ten times for each creature too, which makes 1,080 runs. Of 60 swarms that live like an animal 49 learn to walk. It is 55 with endless energy, 53 where a fall ends nothing, and 7 with a third of the energy. Joints that rub help: 49 and 52 learn with the two stops that do, and 30 without. Grip decides the most: 27 learn on a floor with 0.3 of it, 12 with 0.1 and 1 with 0.03. A hard landing that ends the run was a third stop of fragility: only the stool still learned to walk in half of its runs, 16 of 60 swarms did in all, and so it went.

A race runs on the twin on every device, with both brains in 8 bits. A link holds the same 8-bit brain, the floor and the limits, so it runs the same race to the bit wherever it is opened.

A lesson is a real run of 1,024 creatures on the twin. Its file holds the middle brain of 18 of its 40 generations, or of its 60 when it lives like an animal, and a fingerprint of the first 64 creatures' scores on each of the 25 floors the room can lay. The room works those creatures out again on the visitor's device and compares the fingerprint, so a lesson walks as it was recorded, to the bit.

The Board is 720 runs: 36 lines of 20 seeds. They are recorded by the twin with one command that runs the same way on GitHub's machines and on a laptop. The workflow `swarm-board` splits them over 18 machines when `board/request.json` changes on a branch, or by hand, and hands the records back as one file to download, and once more as text in its log, for a place that cannot reach the file. It never pushes. Each record carries a fingerprint of its numbers and of its last brain, and every push makes three of them again. A headline is the interquartile mean of its runs with a 95% interval from 50,000 resamples, after Agarwal and others (2021), and a run that never got there counts as a failure. `tests/board.test.ts` checks the statistics against the authors' own library.

Run it here makes one of the same runs on the visitor's device. On the twin it ends where the record did, to the bit. A real GPU may round a number another way, and the page says so.

The field belongs to one creature: the champion, or the one that is followed. It walks on without an end, and it is drawn between two ticks of the world, so that it glides on a fast screen. The swarm runs its four-second test in a strip of its own under the field, from the start line, on the same scale as the chart of how far they got. On the GPU the strip is drawn from the GPU's own memory.

Day, night and the accent are kept in the browser under the names that the site uses, so a choice made there counts here at once. The lamps on the wall stand at every five body lengths, and light up when the creature that is drawn in full gets there.

`setting.json` can be changed without a new build. With `"level": "recorded"` nothing learns and no GPU is used: the room plays its lessons. With `"board_runs": "recorded"` the Board loses its Run it here buttons. `largest_swarm` caps the swarm on a small screen and on a large one. A file that is missing or damaged changes nothing.
