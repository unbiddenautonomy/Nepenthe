# The model behind "Ask the band"

`band.bin` holds the numbers, one byte each. `ask/read.ts` runs it, and `ask/train/train.py` made it. `facts.json` is what the page says about it, and `node scripts/ask.ts --write` writes it.

It began as [google/bert_uncased_L-2_H-128_A-2](https://huggingface.co/google/bert_uncased_L-2_H-128_A-2), which Google shares under the Apache License 2.0 (`LICENSE-BERT.txt`). It was changed here: cut down to 8,000 pieces of words, trained further on requests from `ask/train/phrases.py`, given its own answers to choose from, and stored in one byte a number.

The training requests are all put together by a program from phrases written for this project. None came from a visitor.
