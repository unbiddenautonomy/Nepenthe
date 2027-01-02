# Training for the handwriting reader

The programs that train the reader in plAIground's writing pane to read joined-up writing. `lines.py` makes the practice lines, `fonts.py` turns script fonts into pen strokes, `train6.py` trains, `testset.py` makes the test. `jobs.json` lists the versions that are trained side by side. This branch is for training only and is never merged.

The writing comes from [Penstroke](https://huggingface.co/datasets/forbesjon2/penstroke) (UJI Pen Characters v2, Pendigits and PluColl, CC BY 4.0, and Omniglot, MIT) and from the Hershey and EMS pen fonts in [SVG Fonts](https://gitlab.com/oskay/svg-fonts) (EMS: SIL Open Font License 1.1). EMSSociety, EMSBrush and EMSQwandry are never practised on: they are a test.
