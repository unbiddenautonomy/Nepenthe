# Robot school

A small policy pushes a thali and a spoon into place on a tray, and the visitor sees every plan it weighs before it moves.

| Folder | Holds |
| --- | --- |
| `core` | The table, the layouts, the task, the planner and the links, as plain arithmetic that every device rounds the same way. `spec.ts` holds every constant once |
| `demos` | `planner.jsonl`, 300 demonstrations by the planner. Each is a layout number and the fingertip's targets, and replays exactly |
| `golden` | Where twelve pushed-about tables end, to the bit. A change to the table's arithmetic fails a check |
| `room` | The page. `record.ts` is the tool a person teaches with, opened with `?record` |
| `scripts` | `check-rules.ts` stops a clock, unseeded random numbers, or a maths function that devices round differently from entering an episode. It also stops a command that tunes from reading the test's layouts |
| `tests` | Node's test runner. `npm test` |

```sh
npm run dev -w @nepenthe/robot-school                   # the page, at /play/robot-school/
npm run build -w @nepenthe/robot-school                 # the rules, the types, and the page into public/play/robot-school
npm test -w @nepenthe/robot-school
npm run visit -w @nepenthe/robot-school                 # opens the built page and uses it the way a person does
npm run speed -w @nepenthe/robot-school                 # steps of the table a second, on one core
npm run speed -w @nepenthe/robot-school -- --soak 10000 # and ten thousand wild episodes, looking for shapes that sink into each other
npm run golden -w @nepenthe/robot-school                # do the twelve episodes still end where they were recorded?
npm run golden -w @nepenthe/robot-school -- --write     # record them again, after a change that raised `edition` in spec.ts
npm run demos -w @nepenthe/robot-school                 # the planner's 300 again. The same command writes the same file
npm run check-human -w @nepenthe/robot-school -- human.json --write   # a set recorded by hand: checks it, and keeps what replays
```

## The planner

It is ordinary code with no learning in it, and a function of the table and one number alone. It walks round whatever is in the way, and a coin settles the side when both are as good. It pushes the thali from behind. It drives the spoon like a car that cannot turn sharply, and near the outline it tries short strokes on copies of the table and keeps the best. Only its successes are kept as demonstrations.

## What this build changed from the plan

- **Where the tumbler starts.** In a third of layouts it is in the thali's way, in a third in the fingertip's, and in a third anywhere. The plan had two halves. The fork that a visitor sees is about the fingertip.
- **The tray** is one piece, turned by up to 15 degrees, and objects start clear of both outlines and at least 0.08 from a wall, so the fingertip can get behind them.
- **A demonstration ends** when everything has been in place for five moves, and those five are kept.
- **The head-on layouts** come from teaching layouts 10,000 to 49,999, which nothing is taught on. The checking range holds too few with room for a tumbler dead ahead.
