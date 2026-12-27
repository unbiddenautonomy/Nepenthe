# Swarm school

Thousands of point-and-spring creatures learn to walk on the visitor's own GPU. Nothing is downloaded and nothing is trained beforehand.

| Folder | Holds |
| --- | --- |
| `core` | The world, the brains, the noise, the floors, the links, the drawing rules, the wobble test and the race, as plain arithmetic. `spec.ts` holds every constant once. `sim.ts` is the reference the shaders are tested against |
| `twin` | The same world as an engine on the processor. It records every published number, and it is what a visitor without WebGPU gets, in a thread of its own |
| `gpu` | The same world as an engine on the GPU, in four programs. `constants.ts` writes their constants from `spec.ts`, and `parity.ts` checks them against the twin. `scheduler.ts` shares each frame between the learner and the replay, on either engine. `field.ts` draws the replay from the GPU's own memory |
| `room` | The page. `main.ts` runs it, `stage.ts` picks the GPU or the twin, `editor.ts` is the drawing sheet, `race-view.ts` shows a race, `recording.ts` plays a recorded lesson, and `placeholders.ts` holds every colour, size and timing until the room gets its look |
| `exploits` | Creatures that found a hole in the rules, saved with the rules they broke before the hole was closed |
| `golden` | Where twelve random creatures end an episode, to the bit. A change to the world's arithmetic fails a check |
| `zoo` | The six house creatures, their trained champions and their recorded lessons. The dog is the body every speed is measured on |
| `public` | `setting.json`, which is served beside the page |
| `tests` | Node's test runner. `npm test` |
| `scripts` | `check-rules.ts` stops a clock, unseeded random numbers, or a maths function that devices round differently from entering a run. `check-budgets.ts` stops a page over 70 KB |

```sh
npm run dev -w @nepenthe/swarm-school     # the room, at /play/swarm-school/
npm run build -w @nepenthe/swarm-school   # the rules, the types, the page and its size
npm test -w @nepenthe/swarm-school
npm run speed -w @nepenthe/swarm-school             # creature-steps a second for the CPU twin, on one core
npm run learn -w @nepenthe/swarm-school -- --bodies kite --seeds 4   # train swarms on the twin and print a table
npm run floors -w @nepenthe/swarm-school -- --bodies dog  # how a swarm that walks on the flat copes with every other floor
npm run zoo -w @nepenthe/swarm-school              # train the six house creatures again, and store their champions and lessons
npm run fuzz -w @nepenthe/swarm-school              # over 10,000 random bodies through the wobble test and the twin, timed
npm run parity -w @nepenthe/swarm-school            # the GPU programs against the twin, on Chromium's software GPU
npm run acceptance -w @nepenthe/swarm-school        # opens the built room as a visitor does, with a software GPU and without WebGPU, and draws a creature
npm run bench -w @nepenthe/swarm-school             # build the bench page, to open on a real device
npm run golden -w @nepenthe/swarm-school            # do the twelve creatures still end where they were recorded?
npm run golden -w @nepenthe/swarm-school -- --write # record them again, after a change that raised `edition` in spec.ts
```

A run depends on its settings and its seed alone. The noise for every brain number is a hash of the seed, the generation, the pair and the number's place, so a past generation is rebuilt and never stored.

A visitor draws a body on a grid of 16 by 16 squares. `core/draft.ts` keeps each change inside the rules that every body has to pass, and `core/wobble.ts` drives sixteen copies of the finished body at random for two seconds before it may learn. A body that lives at the speed limit, or that stretches to three times its size, is sent back with its busiest point marked.

A race runs on the twin on every device, with both brains in 8 bits. A link holds the same 8-bit brain and the floor, so it runs the same race to the bit wherever it is opened.

A lesson is a real run of 1,024 creatures on the twin. Its file holds the middle brain of 18 of its 40 generations, and a fingerprint of the first 64 creatures' scores on each of the 25 floors the room can lay. The room works those creatures out again on the visitor's device and compares the fingerprint, so a lesson walks as it was recorded, to the bit.

`setting.json` can be changed without a new build. With `"level": "recorded"` nothing learns and no GPU is used: the room plays its lessons. `largest_swarm` caps the swarm on a small screen and on a large one. A file that is missing or damaged changes nothing.
