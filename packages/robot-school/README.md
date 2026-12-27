# Robot school

A small policy pushes a thali and a spoon into place on a tray, and the visitor sees every plan it weighs before it moves.

| Folder | Holds |
| --- | --- |
| `core` | The table, the layouts, the task and the links, as plain arithmetic that every device rounds the same way. `spec.ts` holds every constant once |
| `golden` | Where twelve pushed-about tables end, to the bit. A change to the table's arithmetic fails a check |
| `scripts` | `check-rules.ts` stops a clock, unseeded random numbers, or a maths function that devices round differently from entering an episode. It also stops a command that tunes from reading the test's layouts |
| `tests` | Node's test runner. `npm test` |

```sh
npm test -w @nepenthe/robot-school
npm run speed -w @nepenthe/robot-school                 # steps of the table a second, on one core
npm run speed -w @nepenthe/robot-school -- --soak 10000 # and ten thousand wild episodes, looking for shapes that sink into each other
npm run golden -w @nepenthe/robot-school                # do the twelve episodes still end where they were recorded?
npm run golden -w @nepenthe/robot-school -- --write     # record them again, after a change that raised `edition` in spec.ts
```
