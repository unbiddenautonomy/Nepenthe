# Swarm school

Thousands of point-and-spring creatures learn to walk on the visitor's own GPU. Nothing is downloaded and nothing is trained beforehand.

| Folder | Holds |
| --- | --- |
| `core` | The world, the brains, the noise, the learners, the exam, the floors, the links, the drawing rules, the wobble test, the race and the gait numbers, as plain arithmetic. `spec.ts` holds every constant once, `world.ts` holds what a visitor can change about a creature's life, `food.ts` holds the food, the hunger and the lesson of a creature that eats, and `hurdles.ts` the hurdles, the bars and the lesson on a course. `sim.ts` is the reference the shaders are tested against |
| `twin` | The same world as an engine on the processor. It records every published number, and it is what a visitor without WebGPU gets, in a thread of its own. `lanes.c` is the same step for sixteen creatures at a time, compiled to `lanes.wasm`: 17 to 20 times as fast, and equal to the bit. Where a browser refuses it, the plain twin takes over |
| `gpu` | The same world as an engine on the GPU, in four programs, and a fifth for a creature whose run can end. `constants.ts` writes their constants from `spec.ts`, and `parity.ts` checks them against the twin. `scheduler.ts` shares each frame between the learner and the replay, on either engine. `field.ts` draws the replay from the GPU's own memory |
| `room` | The page. `main.ts` runs it, `stage.ts` picks the GPU or the twin, `editor.ts` is the drawing sheet, `race-view.ts` shows a race, `recording.ts` plays a recorded lesson, `board.ts` shows the Board and makes its runs with `trial.ts`, `gallery.ts` replays the exploits, `evolve.ts` is the wall of bodies that evolve, `panels.ts` fills the Card, the Trace and the Ledger, `solo.ts` follows one creature, `gait.ts` shows how the champion moves, `food.ts` shows the store of one that eats, `world.ts` is the panel with the bars and the muscles, and `words.ts` says what a world is called. The look is the site's: `tokens.css` is a copy of the site's own file, `room.css` adds the few colours that only this room needs, and `look.ts` holds every size and timing |
| `board` | `plan.ts` lists every run the Board needs, `records` holds one line for each, `stats.ts` turns runs into numbers, `results.json` is what the page shows, and `rows.ts` says it in sentences. `bars.ts` lists the runs behind the bars, and `bars` holds them. `food.ts` and `food` do the same for creatures that eat, and `course.ts` and `course` for those on a course. `ledger.json` is what the room has cost |
| `exploits` | Creatures that found a hole in the rules, saved with the rules they broke before the hole was closed |
| `golden` | Where twelve random creatures end an episode, to the bit. A change to the world's arithmetic fails a check |
| `zoo` | The six house creatures, their trained champions and their recorded lessons. The dog, the camel and the kangaroo have bones, joints and a muscle on each side of a leg, and the stool, the tent and the worm are muscle all through. `settled.json` holds the weight that suits each one, `eaters.json` which of them may be made to eat, and `climbers.json` how high each one climbs and how low it ducks. `breed.ts` holds how bodies evolve, and `wall.json` is the recorded wall. `drawn` in `house.ts` keeps the first six drawings, which the Board's runs were made with, and the first dog is still the body every speed is measured on |
| `public` | `setting.json`, which is served beside the page |
| `tests` | Node's test runner. `npm test` |
| `scripts` | `check-rules.ts` stops a clock, unseeded random numbers, or a maths function that devices round differently from entering a run. `check-budgets.ts` stops a page over 86 KB, and a fast engine, a zoo, a Board or a drawing sheet over its own mark. `lanes.ts` compiles the fast engine, and a test fails when the program and its source no longer match |

```sh
npm run dev -w @nepenthe/swarm-school     # the room, at /play/swarm-school/
npm run build -w @nepenthe/swarm-school   # the rules, the types, the page and its size
npm test -w @nepenthe/swarm-school
npm run speed -w @nepenthe/swarm-school             # creature-steps a second for the CPU twin, on one core
npm run learn -w @nepenthe/swarm-school -- --bodies kite --seeds 4   # train swarms on the twin and print a table
npm run floors -w @nepenthe/swarm-school -- --bodies hound  # how a swarm that walks on the flat copes with every other floor
npm run zoo -w @nepenthe/swarm-school -- --kinds animal,lame,food,course  # only the lessons with limits, with food and on a course
npm run zoo -w @nepenthe/swarm-school              # train the six house creatures again, and store their champions and lessons
npm run lanes -w @nepenthe/swarm-school            # compile the fast engine again, after a change to lanes.c or spec.ts. It needs clang
npm run board -w @nepenthe/swarm-school            # record the runs of the Board that have no record yet, on every core. Stop it and start it as you like
npm run board -w @nepenthe/swarm-school -- --check 3  # make three recorded runs again and compare
npm run board -w @nepenthe/swarm-school -- --plan bars            # the same for the runs behind the bars
npm run board -w @nepenthe/swarm-school -- --plan bars --settle   # read those runs, and write down the weight that suits each creature
npm run board -w @nepenthe/swarm-school -- --plan food            # and for the runs of creatures that eat. With --settle it writes down who may be made to
npm run board -w @nepenthe/swarm-school -- --plan course          # and for the runs on a course. With --settle it writes down what each creature comes to
npm run breed -w @nepenthe/swarm-school            # three runs of 2,000 bodies that evolve. Stop it and start it as you like
npm run breed -w @nepenthe/swarm-school -- --wall 2     # write one of those runs into the wall that the room opens with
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

A generation is one test of 8 seconds from the start line. The learner is a simple random search: every brain is tried with some noise added and with the same noise taken away, and the middle brain moves by how much better one did than the other, weighed over the whole swarm. What a brain hears from its senses is put on one scale by what the champion itself felt, and older feelings fade, so a sense that only a falling creature has does not drown the rest. `core/learners.ts` holds it, and the two it is compared with.

The test teaches, and the exam judges. After each generation the champion walks for 20 seconds from each of 64 starts that no swarm practises from: already moving, with its muscles anywhere, at any moment of its beat. It is a good walker if it is still up at the end in 58 of them and goes 25 body lengths or more in the middle one. No score of the exam reaches the learner. `core/exam.ts` holds all of it, and the lessons, the bars and the Board count nothing but good walkers.

A visitor draws a body on a grid of 16 by 16 squares. `core/draft.ts` keeps each change inside the rules that every body has to pass, and `core/wobble.ts` drives sixteen copies of the finished body at random for two seconds before it may learn. A body that lives at the speed limit, or that stretches to three times its size, is sent back with its busiest point marked.

`core/gait.ts` measures how a creature moves, by walking its brain once on the twin: its speed for its size, its energy per distance, the jolts to its head, and when each foot is on the ground. A foot is a point that touches the floor when the body stands at rest, so the numbers work for a drawn creature too. They describe a walk and never score it.

A creature's world can be changed while its swarm learns: how fast its energy comes back, how heavy it is, whether a fall ends its run, whether it is shoved, how thick the air is, how much its joints rub, how much grip the floor has, and which of its muscles are weak or slack. The next generation lives in the new world, and the graphs mark the place. As built, none of this costs a creature anything, and every number of the first version comes out to the same bit.

A creature has a store of energy that is enough for 2 body lengths, if it spends 1 for its weight and distance. Its muscles draw on it, and it fills up again all the time: at 1.5 a second, one that spends 1 can walk 1.5 body lengths a second for good. With less than a quarter left its muscles grow weak, and with nothing left they are slack until some has come back. No run ends of it. The air as built takes half of any speed in 0.14 seconds, and what the joints rub is shared out among the springs at a point, because a point with many springs would be shaken apart otherwise.

A creature can also be made to eat. Then nothing fills its store but food. A piece falls ahead of it or behind it with an even chance, and is gone when it comes near enough or after six seconds. Its brain gets two more senses: how full the store is, and where the food lies. A lesson has 200 generations. In the first 80 it practises, with a full store and food at once, and what counts is the way toward the food and half a body length for each piece. After that it lives on what it finds for 12 seconds, and what counts is the distance ahead, less up to 2 body lengths a second for an empty store. From then on a piece earns it nothing by itself, only through the store.

The two senses keep the scale that they come on. On the scale of what the champion had felt so far, a store that was full all through practice was a sense that never moved, and an exam that starts hungry blew it up a hundred times. Every swarm then seemed to learn all of it in the one generation after practice. Now the exam gets better while they practise.

The exam of one that eats is 64 new places of 48 seconds, and it has to take half of the food ahead of it and half of the food behind it. All 20 swarms of the dog, the camel, the kangaroo, the tent and the worm pass, and the middle swarm of each reaches 97 pieces in 100 or more on both sides. Of the stool only 14 do: the other six learn to run to one side and never to the other, so the room does not offer it food. The exam is asked again with a blindfold on, which hides where the food lies and nothing else, and then none of the 120 passes. A creature gets the switch if 16 of its 20 swarms pass, and `tests/food.test.ts` works that out again from the records. It runs backwards to food behind it, because a side view has no turning, and it has no mark of its own at which it starts to care for food.

A creature can meet hurdles and bars too, whatever its shape. It walks for 60 generations with nothing in its way. Then every generation gets a new course, where the next thing is a hurdle or a bar with an even chance, 2.5 to 4 body lengths behind the last. The first hurdle is 0.05 of the creature's height and the first bar hangs at 1.4. Every fifth generation the champion walks a few courses that nobody practised, and each kind grows harder only if it got past three in four. The score is distance and nothing else. Its brain gets three more senses: how near the next thing is, how high a hurdle it is, and how low a bar.

A bar is the floor's rule upside down, in a second row of heights, and the program is the same for a body that a visitor drew. A touch of either is not a fall. What a champion climbs is the average height of hurdle it gets past, over courses from flat to one and a half times its own height, and what it ducks to is worked out in the same way. The Board teaches each swarm a second time with nothing in its way, since a good walk alone gets over a low hurdle. COURSERESULTS It is climbing and not a jump: `tests/hurdles.test.ts` counts that the dog of the recorded lesson has a foot or a knee on nearly every hurdle it gets past.

A creature walks its course for as long as somebody watches. The hurdles and bars come round again with the floor, and it is set on its feet again after a fall, or after three seconds in which it got no further than half its length.

Bodies can evolve too, on the wall. It has a place for each of sixteen kinds of body, by the number of its feet and by its height over its width, and keeps the best of each. A new body is a changed copy of one of those. It starts with a brain that has never moved and gets one lesson of 256 creatures and 60 generations in an animal's world, and its mark is the exam that every other creature sits. A good walker goes before one that is not. Then body lengths count, times the square root of the body's length, because in body lengths alone the smallest body wins without being faster. The method is MAP-Elites, by Mouret and Clune.

A run follows from its seed: each body is picked from what all but the last sixteen before it came to, so sixteen lessons can go on at once and end in any order. That is why a recorded run is only its seed and two numbers a lesson, and why the room can take one up and go on. Three runs of 2,000 bodies are in `board/breeds`. The best of each kind in them was taught five times more from new seeds, and gave its place to the next best unless four of those lessons made a good walker. WALLRESULTS

Every part of a trunk and a neck is braced twice. With single triangles a hard step could turn one inside out for good, and the swarm of that time then walked after 40 generations or never, not after 21 to 25. A creature with bones starts in the setting of an animal, and its lessons are recorded there only. A creature that is muscle all through starts in the room as built, and has a lesson of each.

Living like an animal is one of the two settings: energy that comes back at 1.5 a second, a fall that ends the run, thin air, joints that rub, and a weight that suits the creature. The weight was settled by 840 runs, 20 for each creature at each of seven weights. It is the heaviest at which 18 of 20 swarms end with a good walker, and `tests/bars.test.ts` works it out again from the records. All six creatures have such a weight, and a creature that had none at which 16 of 20 do would leave the room.

The other stops of the bars were run 20 times for each creature too, which makes 2,520 runs. Of 120 swarms that live like an animal, 118 end with a good walker. It is 115 with endless energy, 119 where a fall ends nothing, and 47 with a third of the energy. Joints that rub help the camel most: 20 of its swarms make a good walker with them and 12 without. Grip decides the most: with a tenth of it the dog's swarms make none, the camel's 2, and the creatures without legs still make one nearly every time.

A race runs on the twin on every device, with both brains in 8 bits. A link holds the same 8-bit brain, the floor and the limits, so it runs the same race to the bit wherever it is opened.

A lesson is a real run of 512 creatures on the twin, the first seed whose last champion is a good walker. Its file holds the middle brain of 12 of its 60 generations, and a fingerprint of the first 64 creatures' scores on each of the 25 floors the room can lay. The room works those creatures out again on the visitor's device and compares the fingerprint, so a lesson walks as it was recorded, to the bit.

The Board is 720 runs: 36 lines of 20 seeds. They are recorded by the twin with one command that runs the same way on GitHub's machines and on a laptop. The workflow `swarm-board` splits them over 18 machines when `board/request.json` changes on a branch, or by hand, and hands the records back as one file to download, and once more as text in its log, for a place that cannot reach the file. It never pushes. Each record carries a fingerprint of its numbers and of its last brain, and every push makes three of them again. The room's own learner ends with a good walker in 114 of its 120 runs, at least 18 of 20 for every creature, and the evolution strategy that it taught with at first in 86. A headline is the interquartile mean of its runs with a 95% interval from 50,000 resamples, after Agarwal and others (2021), and a run that never got there counts as a failure. `tests/board.test.ts` checks the statistics against the authors' own library.

Run it here makes one of the same runs on the visitor's device. On the twin it ends where the record did, to the bit. A real GPU may round a number another way, and the page says so.

The field belongs to one creature: the champion, or the one that is followed. It walks on without an end, and it is drawn between two ticks of the world, so that it glides on a fast screen. The swarm runs its eight-second test in a strip of its own under the field, from the start line, on the same scale as the chart of how far they got. On the GPU the strip is drawn from the GPU's own memory. On the processor it shows 128 creatures of the swarm, because the browser's own pen draws them line by line. Neither is drawn while it is scrolled out of sight.

Day, night and the accent are kept in the browser under the names that the site uses, so a choice made there counts here at once. The lamps on the wall stand at every five body lengths, and light up when the creature that is drawn in full gets there.

`setting.json` can be changed without a new build. With `"level": "recorded"` nothing learns and no GPU is used: the room plays its lessons. With `"board_runs": "recorded"` the Board loses its Run it here buttons. `largest_swarm` caps the swarm on a small screen and on a large one. A file that is missing or damaged changes nothing.
