# Robot school

A small policy pushes things into place, from a thali on a tray to a table laid for eight, and through six puzzles with walls. The visitor sees every plan it weighs before it moves, and can try all of it by hand.

| Folder | Holds |
| --- | --- |
| `core` | The table, the layouts, the task, the planner and the links, as plain arithmetic that every device rounds the same way. `spec.ts` holds every constant once. `feast` is the same for the big tables and the puzzles, where a table has any size and up to forty things |
| `demos` | `planner.jsonl`, 300 demonstrations by the planner. Each is a layout number and the fingertip's targets, and replays exactly |
| `train` | `train.py` trains the one network by any of the rules, on rows that the room's own code wrote. Python never runs the table. `pusht.py` teaches the same network Push-T and scores it in its official simulator. `learners` keeps the networks whose mistakes the planner put right, so that every demonstration can be made again |
| `board` | The Board's records: one file for each trained network, with how every layout ended. `pusht.jsonl` holds Push-T's, and `big.json` the big tables' and the puzzles' |
| `golden` | Where twelve pushed-about tables end, and twenty episodes of each method, to the bit. `big.json` holds nine more of each, one for every big table and puzzle. A change to the arithmetic fails a check |
| `public` | What is fetched when it is needed: `weights`, for each method one network for the small table and one for the big ones, `board.json`, `recorded/floor.bin`, and `setting.json` |
| `room` | The page. `player.ts` plays an episode against the clock, and `fan.ts` draws the plans that are weighed, and `hand.ts` is what a visitor's hand does. `panels` holds the Board, the Card, the Trace and the Ledger, and `site.ts` speaks with the site. `?record` opens the tool a person teaches with, and `?bench` measures a device |
| `scripts` | `check-rules.ts` stops a clock, unseeded random numbers, or a maths function that devices round differently from entering an episode. It also stops a command that tunes from reading the test's layouts. `check-budgets.ts` stops a page that has grown too heavy |
| `tests` | Node's test runner. `npm test` |

```sh
npm run dev -w @nepenthe/robot-school                   # the page, at /play/robot-school/
npm run build -w @nepenthe/robot-school                 # the rules, the types, and the page into public/play/robot-school
npm test -w @nepenthe/robot-school
npm run visit -w @nepenthe/robot-school                 # opens the built page and uses it the way a person does
npm run speed -w @nepenthe/robot-school                 # steps of the table a second, on one core
npm run speed -w @nepenthe/robot-school -- --soak 10000 # and ten thousand wild episodes, looking for shapes that sink into each other
npm run golden -w @nepenthe/robot-school                # do the golden episodes still end where they were recorded?
npm run golden -w @nepenthe/robot-school -- --write     # record them again, after a change that raised `edition` in spec.ts
npm run demos -w @nepenthe/robot-school                 # the planner's 300 again. The same command writes the same file
npm run rows -w @nepenthe/robot-school -- --out /tmp/rows.bin   # demonstrations to training rows
npm run score -w @nepenthe/robot-school -- --weights /tmp/flow.rsw   # plays the checking layouts, never the test
npm run board -w @nepenthe/robot-school                 # trains and scores whatever the Board still lacks, and picks up where it stopped
npm run board -w @nepenthe/robot-school -- --check      # plays three recorded answers again and compares them
npm run big-rows -w @nepenthe/robot-school -- --tables 2500 --out /tmp/k0.bin   # lessons on big tables, as training rows
npm run board-big -w @nepenthe/robot-school             # scores all four methods on the big tables and the puzzles. --check plays some again
npm run board-page -w @nepenthe/robot-school            # the records to public/board.json
npm run floor -w @nepenthe/robot-school                 # records the episodes that play when the room is resting
npm run loop -w @nepenthe/robot-school                  # films the loop and the poster that the site shows. It needs ffmpeg
npm run check-human -w @nepenthe/robot-school -- human.json --write   # a set recorded by hand: checks it, and keeps what replays
```

## The planner

It is ordinary code with no learning in it, and a function of the table and one number alone. It walks round whatever is in the way, and a coin settles the side when both are as good. It pushes the thali from behind. It drives the spoon like a car that cannot turn sharply, and near the outline it turns it, slides it and nudges it by its end. Now and then its hand is jogged, so that what it does next shows how to recover. Only its successes are kept as demonstrations.

## Training

```sh
python -m venv /tmp/venv && /tmp/venv/bin/pip install -r packages/robot-school/train/requirements.txt
/tmp/venv/bin/python packages/robot-school/train/train.py --rows /tmp/rows.bin --method flow --seed 0 --out /tmp/flow.rsw
/tmp/venv/bin/python packages/robot-school/train/check_export.py /tmp/flow.rsw   # Node and PyTorch give the same numbers
/tmp/venv/bin/python packages/robot-school/train/check_toy.py                    # flow and diffusion find both of two clusters, regression their middle
```

It needs no GPU. `spec.json` carries every number that Python needs, and a test compares it with `core/spec.ts`.

## The big tables and the puzzles

`core/feast` holds one table for all of them: a square of any size, a list of things, a list of outlines, and a list of walls. The small table is one of these too, and a test plays both and compares them to the bit. Three problems are tables laid for two, four and eight people. The other six are puzzles: a gate, two sides to swap, a glass in the doorway, a narrow shelf, a long way round, and a drawer to sort. Every one is laid afresh from its layout number.

- **One network for all nine.** It looks at the five things nearest to the fingertip, the two nearest that can go to their outlines now, and the three nearest walls. So a table for eight looks no bigger to it than a table for two.
- **What it is told, and what it learns.** Ordinary code (`match.ts` and `order.ts`) settles which thali belongs in which outline, what is still to do and what has to wait for another, and gives the next corner on a way round walls, as a map in a car would. The network learns the rest: what to take next, how to get behind it, and how to push it there without knocking anything over. The planner is told the same.
- **Rare lessons are drawn often.** A policy that is beside something nearly always has to push it, and seldom has to walk off, because the thing is done or because it stands on the wrong side. Few rows show that, and a network that had seen them as seldom as they come stood by a finished spoon or pushed it the wrong way. So walking off is a kind of its own, and training draws every kind equally often.
- **An episode ends** after 200 moves for each outline, or 300 between walls. That is about twice what the planner takes.
- **The teacher goes gently near glass.** At first it walked up to a tumbler nearly as fast as a tumbler can bear, and a network that copied it with small mistakes tipped one on every third table for one. Now the teacher's target is never more than a hair past the place where the two would touch.

```sh
npm run big-rows -w @nepenthe/robot-school -- --tables 2500 --walled 0.3 --out /tmp/k0.bin                                   # the planner alone
npm run big-rows -w @nepenthe/robot-school -- --tables 8000 --from 40000 --walled 0.3 --learner /tmp/r.rsw --out /tmp/k1.bin   # the policy so far begins, and the planner takes its hand
npm run big-rows -w @nepenthe/robot-school -- --tables 8000 --from 50000 --learner /tmp/r.rsw --out /tmp/k2.bin                # and once more, with the network that learned from those
ROBOT_SPEC=feast.json python train/train.py --rows /tmp/k0.bin,/tmp/k1.bin,/tmp/k2.bin --method flow --batch 512 --near 16 --steps 200000 --threads 4 --out public/weights/feast-flow.rsw
ROBOT_SPEC=feast.json python train/check_export.py public/weights/feast-flow.rsw                                               # Node and PyTorch give the same numbers
```

All three networks are taught by that last line, with the same rows and as many steps, and with `diffusion-plan` or `regression` for the method. The networks that had a go first are not kept, so these rows cannot be made again to the byte. The commands make others like them.

## The Board

`tools/robot/board-plan.ts` lists every network and every question that each one is asked, and `npm run board` answers whatever has no record yet. Set `PYTHON` to a Python with the packages in `train/requirements.txt`. Training is on a processor. Scoring runs the room's own code on layouts 200,000 to 200,499, which no command that teaches, tunes or chooses will read. An interval is made from 2,000 resamples of both the seeds and the layouts. The network that the room runs is seed 0, settled before it was trained.

A training is the same only on the same machine, because PyTorch promises no more. The records say which machine it was. Scoring is the same everywhere, to the bit, so CI plays three of the records again on every push, and a visitor can do the same for any layout.

After new weights: `npm run golden -- --write`, `npm run board-big` for the big ones, `npm run board-page`, `npm run floor`, `npm run build`, `npm run loop`.

## The setting

`public/setting.json` can be changed without a build. `level` set to `recorded` plays the recorded episodes and fetches no network. `candidates` sets how many plans are drawn on a phone and on a laptop. `board_runs` set to `recorded` takes "Run it here" away.

## What this build changed from the plan

- **Where the tumbler starts.** In a third of layouts it is in the thali's way, in a third in the fingertip's, and in a third anywhere. The plan had two halves. The fork that a visitor sees is about the fingertip.
- **The tray** is one piece, turned by up to 15 degrees, and objects start clear of both outlines and at least 0.08 from a wall, so the fingertip can get behind them.
- **A demonstration ends** when everything has been in place for five moves, and those five are kept.
- **The head-on layouts** come from teaching layouts 10,000 to 49,999, which nothing is taught on. The checking range holds too few with room for a tumbler dead ahead.
- **What the policy sees** is 46 numbers told from the fingertip, and turned to face whatever is nearest to it. Before that turn, it walked straight into a tumbler that stood dead ahead in 40% of a sample of layouts, and after it in 7%. The plan began with 29 places on the table and allowed this change if the learning check needed it. The plan it writes is told the same way.
- **The time** is 16 numbers and not 32, to make room for those.
- **Diffusion** uses Diffusion Policy's own schedule, a squared cosine, and not evenly rising noise.
- **Training rows** stop where everything first lies in place, are turned and mirrored as the table allows, and every kind of row is drawn equally often: pushing each thing, the spoon's last stretch, walking, and having the tumbler in the way.
- **Corrections.** 1,600 demonstrations are the planner's alone, and about 9,500 more begin with the policy that was taught so far, in five rounds. A sixth was tried, and it made no difference that 1,000 layouts could show. The planner takes its hand and shows how to go on, as in DAgger and HG-DAgger. The policy's own moves are never learned from. `npm run teach` does the whole of it.
- **The policy plans again before every move,** where Diffusion Policy carries out eight. That was chosen on checking and teaching layouts, where the fewer moves it carried out the more trays it set, and the Board shows 1, 2, 4, 8 and 16. The room shows all thirty plans at every fourth move, so that a person can follow it.
- **The four methods stand side by side,** and no scene is picked to make one of them lose. The plan hoped to show plain regression tipping a tumbler that stands exactly in the way at least twice as often as flow matching. With these networks it tips 1 of 200 and flow matching none, so that demonstration is gone, as was agreed. A visitor picks a method, or hands the same moment to another one, and chooses how many moves of a plan are carried out. The Board asks all three learned methods the same questions.
- **Diffusion names the finished plan,** as flow matching does here. Asked for the noise, as in the paper, a network of this size with this training sets no full tray in 4 steps, and 19% of them in 100. The Board shows both.
- **Training is longer,** 120,000 steps of 512 rows. On 1,000 layouts kept for choosing, that set 83% of the full trays where 60,000 steps set 76%, before the weights were cut more finely. It mattered more than twice the demonstrations did.
- **The first moves of a plan count for more in training,** halving with every four moves, because it plans again long before the last.
- **Weights are cut to 8 bits with a scale for every output of a layer,** and not one for the whole layer. It halves the rounding error or better, for 9 KB. On 1,000 layouts kept for choosing, the trays that are set do not differ measurably either way. Cutting them at all does cost something: over 1,200 episodes the three small networks finished 37 that the uncut ones missed, and missed 63 that those finished, which is about 2 points.
- **A tumbler comes down in some lessons,** because that is what a visitor is asked to do.
- **The table goes on while a hand holds something.** The plan had the world wait, and it looked broken. What is held is put where the hand is before every move, so the policy sees it travel and goes after it. A link keeps the whole of it as one thing, at 4 bytes a move, and links from before still play.
