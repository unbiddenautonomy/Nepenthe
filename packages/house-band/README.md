# House band

Endless house music, worked out in the visitor's browser. A catalogue number such as `H-MB8C` fixes every note, so a short link replays the same track anywhere. No samples, no audio library, no server.

| Folder | Holds |
| --- | --- |
| `core` | The composer: a number, a bar and the visitor's card go in, notes come out, each with the reason it is there. Also how the band fits around the card, what a visitor can change (`version.ts`), who plays on what and with which roll of the dice (`lineup.ts`), and the links that hold all of it |
| `styles` | House, as data: tempo, chords, rhythms, who plays when, and three flavours |
| `synth` | Seven instruments, the room, the echo, the mix and the file writer |
| `engine` | The band on the browser's sound thread, and the page's side of it: the first tap, pausing, phone calls, slow devices |
| `room` | The page. `bench.ts` is the line to type in and everything around the model, `controls.ts` is what is worked by hand, `desk.ts` holds the visitor's version and the one being heard, `roll.ts` is the moving paper and `card.ts` the visitor's notes. Every colour and size is in `look.css` |
| `ask` | "Ask the band": the small model that turns a visitor's words into moves (`read.ts`), the keyword list it has to beat, what a move does to a version (`change.ts`), the steps taken and what "more" and "too much" mean after them (`history.ts`), the words a visitor teaches (`taught.ts`), the test requests in `data`, and in `train` the program that made the model |
| `golden` | Fingerprints of twenty tracks, their notes and their sound files. A change to either fails a check |

The first three folders hold plain arithmetic with nothing from a browser in it. `scripts/check-rules.ts` enforces that, and stops anything browsers may round differently.

```sh
npm run build                                  # the rules and the types; run these from this folder
npm test                                       # 1,000 tracks of ten minutes, tuning, timing, loudness
npm run sound                                  # twenty whole sides: the same bytes, the right loudness, about a minute
node scripts/fit.ts                            # how well the band fits around 1,000 random cards
npm run browsers -- chromium                   # the same tracks and the room in a real browser; also firefox and webkit, and --visit for the room alone
node scripts/page.ts --serve                   # the room, on this machine
node scripts/ask.ts --misses                   # how many test requests the model gets right, against a keyword list
node scripts/ask.ts --try "slower, no hats"    # what it makes of one request
node scripts/chains.ts                         # where twenty chains such as "darker", "more", "too much" end
node scripts/words.ts                          # whether it points at the word a person would underline
node scripts/plain.ts                          # about 900 plain requests: every player by every name, every usual way to say one thing
npm run golden -- --write                      # record the twenty tracks' notes again, after a change to the composer
npm run sound -- --write                       # record their sound again, after any change that can be heard
node ../../tools/band/print.ts H-MB8C 25 8     # eight bars from bar 25, as text, with reasons
node ../../tools/band/listen.ts H-MB8C 25 32   # the same track in every flavour, as sound files
node ../../tools/band/measure.ts H-MB8C 25 32  # how loud each flavour is, and each player alone
```

Once the site is public, a change to the composer's notes must raise `EDITION` in `core/link.ts`, or shared links will play something else. A change to the instruments does not.
