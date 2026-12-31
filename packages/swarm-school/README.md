# Swarm school

Thousands of point-and-spring creatures learn to walk on the visitor's own GPU. Nothing is downloaded and nothing is trained beforehand.

| Folder | Holds |
| --- | --- |
| `core` | The world, the brains, the noise, the learners, the exam, the floors, the links, the drawing rules, the wobble test, the race and the gait numbers, as plain arithmetic. `spec.ts` holds every constant once, `world.ts` holds what a visitor can change about a creature's life, `flesh.ts` what each point of a body weighs, `pay.ts` what a walk earns and what it costs, `start.ts` where a run begins, and `hurdles.ts` the hurdles, the bars and the lesson on a course. `sim.ts` is the reference the shaders are tested against |
| `twin` | The same world as an engine on the processor. It records every published number, and it is what a visitor without WebGPU gets, in a thread of its own. `lanes.c` is the same step for four creatures at a time, compiled to `lanes.wasm`: 26 to 30 times as fast, and equal to the bit. Where a browser refuses it, the plain twin takes over |
| `gpu` | The same world as an engine on the GPU, in four programs. `constants.ts` writes their constants from `spec.ts`, and `parity.ts` checks them against the twin. `scheduler.ts` shares each frame between the learner and the replay, on either engine. `field.ts` draws the replay from the GPU's own memory |
| `room` | The page. `main.ts` runs it, `stage.ts` picks the GPU or the twin, `editor.ts` is the drawing sheet, `race-view.ts` shows a race, `recording.ts` plays a recorded lesson, `board.ts` shows the Board and makes its runs with `trial.ts`, `gallery.ts` replays the exploits, `evolve.ts` is the wall of bodies that evolve, `panels.ts` fills the Card, the Trace and the Ledger, `skin.ts` ties a creature's looks to its bones, `solo.ts` follows one creature, `gait.ts` shows how the champion moves and what its walk costs it, `world.ts` is the panel with the bars and the muscles, and `effects.ts` shows what each bar does, and `words.ts` says what a world is called. The look is the site's: `tokens.css` is a copy of the site's own file, `room.css` adds the few colours that only this room needs, and `look.ts` holds every size and timing |
| `board` | `plan.ts` lists every run the Board needs, `records` holds one line for each, `stats.ts` turns runs into numbers, `results.json` is what the page shows, and `rows.ts` says it in sentences. `bars.ts` lists the runs behind the bars, and `bars` holds them. `effects.json` is what the page shows of them. `course.ts` and `course` do the same for those on a course. All of the records are from before the walk of December 2026, so `setting.json` keeps them out of the room until they are made again. `ledger.json` is what the room has cost |
| `exploits` | Creatures that found a hole in the rules, saved with the rules they broke before the hole was closed. `waiter.json` is another kind: a dog that was also paid for its balance, beside the same swarm paid for distance alone |
| `golden` | Where twelve random creatures end an episode, to the bit. A change to the world's arithmetic fails a check |
| `zoo` | The house creatures, their trained champions and their recorded lessons. Eight are drawn after animals, with bones, muscles that pull across the joints, and legs in three parts as theirs are. The stool, the tent and the worm are muscle all through. `skins.ts` holds what the animals look like over their bones, which the simulation knows nothing of. `climbers.json` holds how high each one climbs and how low it ducks. `breed.ts` holds how bodies evolve, and `wall.json` is the recorded wall. `animals.ts` holds four real animals and how hard each was measured to push. |
| `public` | `setting.json`, which is served beside the page |
| `tests` | Node's test runner. `npm test` |
| `scripts` | `check-rules.ts` stops a clock, unseeded random numbers, or a maths function that devices round differently from entering a run. `check-budgets.ts` stops a page over 96 KB, and a fast engine, a zoo, a Board or a drawing sheet over its own mark. `lanes.ts` compiles the fast engine, and a test fails when the program and its source no longer match |

```sh
npm run dev -w @nepenthe/swarm-school     # the room, at /play/swarm-school/
npm run build -w @nepenthe/swarm-school   # the rules, the types, the page and its size
npm test -w @nepenthe/swarm-school
npm run speed -w @nepenthe/swarm-school             # creature-steps a second for the CPU twin, on one core
npm run learn -w @nepenthe/swarm-school -- --bodies kite --seeds 4   # train swarms on the twin and print a table
npm run floors -w @nepenthe/swarm-school -- --bodies hound  # how a swarm that walks on the flat copes with every other floor
npm run zoo -w @nepenthe/swarm-school -- --kinds home,lame   # only these kinds of lesson
npm run zoo -w @nepenthe/swarm-school              # train the house creatures again, and store their champions and lessons
npm run lanes -w @nepenthe/swarm-school            # compile the fast engine again, after a change to lanes.c or spec.ts. It needs clang
npm run board -w @nepenthe/swarm-school            # record the runs of the Board that have no record yet, on every core. Stop it and start it as you like
npm run board -w @nepenthe/swarm-school -- --check 3  # make three recorded runs again and compare
npm run board -w @nepenthe/swarm-school -- --plan bars            # the same for the runs behind the bars
npm run board -w @nepenthe/swarm-school -- --plan course          # and for the runs on a course. With --settle it writes down what each creature comes to
npm run breed -w @nepenthe/swarm-school            # three runs of 2,000 bodies that evolve. Stop it and start it as you like
npm run breed -w @nepenthe/swarm-school -- --random   # three more with as many bodies that are all random tangles
npm run breed -w @nepenthe/swarm-school -- --wall     # write the middle one of the three into the wall that the room opens with
npm run board-results -w @nepenthe/swarm-school    # work out what the page shows from the records
npm run effects -w @nepenthe/swarm-school          # the same for what each bar does, from the runs behind the bars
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

Nobody shows a creature how to walk. `core/pay.ts` pays it for its pace, up to that of an animal of its height that walks without hurry, which is a Froude number of 0.2. Going faster earns nothing more. Six costs come off that pay, and each is counted for the way that the creature went: the work of its muscles, muscles that never let go, a foot that lands hard, a foot that hits the floor at speed or slides on it, knocks that go through the whole body, and muscles that change their mind all the time. A fall ends the run, and so does a bone that bends the wrong way. The costs grow with the walk: they count for nothing while the swarm lies still, and in full once its middle creature keeps the pace that the exam asks for. Before that all they would teach is to lie still or to creep, and a rough gait that was learned without them does not go away. Two things are built in. Every brain hears a beat that is timed to the length of the legs, and the two halves of a body share one brain, half a beat apart.

Everybody lives in one world. Gravity is 12, there is no air, and joints rub. A long muscle pulls harder than a short one, and every muscle can do the same work in one pull. The parts of the dog weigh what was measured on [German shepherds](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6195294/). Every other body has the same flesh all over, so a paw weighs less than a chest, and no point weighs less than its springs can hold still.

The pairs of a swarm set out from 16 starts, which are new in every generation. In two of them the creature stands still, and from there each is a little harder than the one before: the body is pushed, every joint gets a kick, and the muscles are pulled anywhere. How hard is a share of the pace of an unhurried walk, so a small creature is not shoved harder than a large one. A start is marked on its own, so that a hard one counts as much as an easy one.

The test teaches, and the exam judges. After each generation the champion walks for 20 seconds from each of 64 starts that no swarm practises from: already moving, at any moment of its beat. It is a good walker if it is still up at the end in 61 of them and keeps up 60% of the pace of an unhurried walk in the middle one. For the dog that is 26 body lengths. No score of the exam reaches the learner. `core/exam.ts` holds all of it, and the lessons, the bars and the Board count nothing but good walkers.

A visitor draws a body on a grid of 16 by 16 squares. `core/draft.ts` keeps each change inside the rules that every body has to pass, and `core/wobble.ts` drives sixteen copies of the finished body at random for two seconds before it may learn. A body that lives at the speed limit, or that stretches to three times its size, is sent back with its busiest point marked.

`core/gait.ts` measures how a creature moves, by walking its brain once on the twin: its speed for its size, its energy per distance, the jolts to its head, and when each foot is on the ground. A foot is a point that touches the floor when the body stands at rest, so the numbers work for a drawn creature too. They describe a walk and never score it. It also works out what each of the six costs comes to, which is what the room lists.

A creature's world can be changed while its swarm learns: how fast its energy comes back, how heavy it is, whether a fall ends its run, whether it is shoved, how thick the air is, how much its joints rub, how much grip the floor has, and which of its muscles are weak or slack. The next generation lives in the new world, and the graphs mark the place.

So can its lesson. Eleven dials turn what it is paid for and how it is taught: the pace, each of the six costs, the beat of its metronome, how rough the starts are, how much the brains of a swarm differ, and how large a step the champion takes. Each is a multiple of the number in `spec.ts`, and `world.ts` holds their stops. The beat goes with the pace that is paid for, as a running animal steps quicker than a walking one. The exam does not follow the dials: it asks for a walk, whatever was paid for.

At home a creature's energy never runs out, and what it spends counts as a cost. A visitor can give it a store that is enough for one body length, if it spends 1 for its weight and distance. It fills up again all the time: at 1.5 a second, one that spends 1 can walk 1.5 body lengths a second for good. With less than a quarter left its muscles grow weak, and with nothing left they are slack until some has come back. No run ends of it.

A creature can meet hurdles and bars too, whatever its shape. The room keeps them off with `"hurdles": "off"` until they are taught again on the new walk. It walks for 60 generations with nothing in its way. Then every generation gets a new course, where the next thing is a hurdle or a bar with an even chance, 2.5 to 4 body lengths behind the last. The first hurdle is 0.05 of the creature's height and the first bar hangs at 1.4. Every fifth generation the champion walks a few courses that nobody practised, and each kind grows harder only if it got past three in four. A lesson has 340 generations. Its brain gets three more senses: how near the next thing is, how high a hurdle it is, and how low a bar.

A bar is the floor's rule upside down, in a second row of heights, and the program is the same for a body that a visitor drew. A touch of either is not a fall. What a champion climbs is the average height of hurdle it gets past, over courses from flat to one and a half times its own height, and what it ducks to is worked out in the same way. The Board teaches each swarm a second time with nothing in its way, since a good walk alone gets over a low hurdle.

A creature walks its course for as long as somebody watches. The hurdles and bars come round again with the floor, and it is set on its feet again after a fall, or after three seconds in which it got no further than half its length.

Bodies can evolve too, on the wall. It has a place for each of sixteen kinds of body, by the number of its feet and by its height over its width, and keeps the best of each. A new body is a changed copy of one of those. It starts with a brain that has never moved and gets one lesson, and its mark is the exam that every other creature sits. A good walker goes before one that is not. Then body lengths count, times the square root of the body's length, because in body lengths alone the smallest body wins without being faster. The method is MAP-Elites, by Mouret and Clune.

A run follows from its seed: each body is picked from what all but the last sixteen before it came to, so sixteen lessons can go on at once and end in any order. That is why a recorded run is only its seed and two numbers a lesson, and why the room can take one up and go on. Three runs of 2,000 bodies, and three of as many random tangles, are in `board/breeds`. They are from before the new walk.

Every part of a trunk and a neck is braced twice. With single triangles a hard step could turn one inside out for good, and the swarm of that time then walked after 40 generations or never, not after 21 to 25.

To a muscle, a larger body and a stronger pull of the ground are the same thing, so size is one bar. Real animals stand on it by strength: a bushbaby that jumps was measured to push with 18 times its weight, a running hare with 4.3 on one hind foot, a jumping dog with 3.2 and a running elephant with 1.0 on one hind foot, as [Alexander, 1985](https://cob.silverchair.com/jeb/article-pdf/115/1/231/2432835/jexbio_115_1_231.pdf) gathered it. An animal's place is the weight at which the creature's own feet push as hard, one against one and two against two, so the places move with the creature. The dog's hind legs can push with 3.9 times its weight before their weakest joint gives way, where 3.2 was measured, and nobody tuned one to the other.

A race runs on the twin on every device, with both brains in 8 bits. A link holds the same 8-bit brain, the floor and the limits, so it runs the same race to the bit wherever it is opened.

A lesson is a real run of 512 creatures on the twin, the first seed whose last champion is a good walker. Its file holds the middle brain of 16 of its 220 generations, and a fingerprint of the first 64 creatures' scores on each of the 25 floors the room can lay. The room works those creatures out again on the visitor's device and compares the fingerprint, so a lesson walks as it was recorded, to the bit.

The Board is lines of 20 seeds each, and `board/plan.ts` lists them. They are recorded by the twin with one command that runs the same way on GitHub's machines and on a laptop. The workflow `swarm-board` splits them over 18 machines when `board/request.json` changes on a branch, or by hand, and hands the records back as one file to download, and once more as text in its log, for a place that cannot reach the file. It never pushes. Each record carries a fingerprint of its numbers and of its last brain, and `--check 3` makes three of them again. A headline is the interquartile mean of its runs with a 95% interval from 50,000 resamples, after Agarwal and others (2021), and a run that never got there counts as a failure. `tests/board.test.ts` checks the statistics against the authors' own library.

Run it here makes one of the same runs on the visitor's device. On the twin it ends where the record did, to the bit. A real GPU may round a number another way, and the page says so.

The field belongs to one creature: the champion, or the one that is followed. It walks on without an end, and it is drawn between two ticks of the world, so that it glides on a fast screen. The swarm runs its eight-second test in a strip of its own under the field, from the start line, on the same scale as the chart of how far they got. On the GPU the strip is drawn from the GPU's own memory. On the processor it shows 128 creatures of the swarm, because the browser's own pen draws them line by line. Neither is drawn while it is scrolled out of sight.

Day, night and the accent are kept in the browser under the names that the site uses, so a choice made there counts here at once. The lamps on the wall stand at every five body lengths, and light up when the creature that is drawn in full gets there.

`setting.json` can be changed without a new build. With `"level": "recorded"` nothing learns and no GPU is used: the room plays its lessons. With `"board_runs": "recorded"` the Board loses its Run it here buttons. `"records": "off"` hides the Board, the wall and what each bar does, and `"hurdles": "off"` the course. `largest_swarm` caps the swarm on a small screen and on a large one. A file that is missing or damaged changes nothing.
