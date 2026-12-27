# Swarm school

Thousands of point-and-spring creatures learn to walk on the visitor's own GPU. Nothing is downloaded and nothing is trained beforehand.

| Folder | Holds |
| --- | --- |
| `core` | The world, the brains, the noise, the floors and the links, as plain arithmetic. `spec.ts` holds every constant once |
| `tests` | Node's test runner. `npm test` |
| `scripts` | `check-rules.ts` stops a clock, unseeded random numbers, or a maths function that devices round differently from entering a run |

```sh
npm run build -w @nepenthe/swarm-school   # the rules and the types
npm test -w @nepenthe/swarm-school
```

A run depends on its settings and its seed alone. The noise for every brain number is a hash of the seed, the generation, the pair and the number's place, so a past generation is rebuilt and never stored.
