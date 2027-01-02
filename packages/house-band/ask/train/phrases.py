"""
Writes the requests the model learns from. Every request is put together from phrases below, so its right answer is
known. Nothing here was collected from anyone.

A request holds up to three moves. A move is a target and what to do with it:
  dials    tempo bright space drums mood pump bassBusy chordsBusy tuneBusy     down, up, and for the tempo also "to" a number
  voices   kick clap hats hands bass chords tune yours beat     down, up, off, on, only
  sounds   bassSound chordsSound tuneSound     one of its three instruments, or another one
  rolls    kickRoll ... tuneRoll beatRoll allRoll     do, for a new part, or keep, for a part that stays
  actions  break drop new undo reset     do
           more less flip     do, for what is said about the last change
           scene     do, which marks a place or a moment that moves several faders as one set
A request can also ask for something the band cannot do, which is marked `outside`.

The words that carry each move are marked as the request is put together, so that the model also learns where to look.

The phrases are here and, for the longer lists, in sayings.txt.
"""
import os, random, re

DIALS = ['tempo', 'bright', 'space', 'drums', 'mood', 'pump', 'bassBusy', 'chordsBusy', 'tuneBusy']
VOICES = ['kick', 'clap', 'hats', 'hands', 'bass', 'chords', 'tune', 'yours', 'beat']
SOUNDS = ['bassSound', 'chordsSound', 'tuneSound']
ROLLS = ['kickRoll', 'clapRoll', 'hatsRoll', 'handsRoll', 'bassRoll', 'chordsRoll', 'tuneRoll', 'beatRoll', 'allRoll']
ACTIONS = ['break', 'drop', 'new', 'undo', 'reset', 'more', 'less', 'flip', 'scene']
TARGETS = DIALS + VOICES + SOUNDS + ROLLS + ACTIONS
DIAL_WAYS = ['none', 'down', 'up', 'to']
VOICE_WAYS = ['none', 'down', 'up', 'off', 'on', 'only']
SOUND_WAYS = ['none', 'one', 'two', 'three', 'other']
ROLL_WAYS = ['none', 'do', 'keep']
SIZES = ['little', 'plain', 'lots']

# Words that finish "make it ...", as they are and as a comparison.
ADJECTIVES = {
    ('tempo', 'up'): 'fast/faster quick/quicker speedy/speedier rapid/- hurried/- brisk/brisker upbeat/- pacy/pacier zippy/zippier',
    ('tempo', 'down'): 'slow/slower sluggish/- unhurried/- leisurely/- laggy/- slowed/-',
    ('bright', 'up'): 'bright/brighter crisp/crisper sharp/sharper clear/clearer sparkly/sparklier shiny/shinier glassy/- sizzling/- brilliant/- shimmery/- trebly/- tinny/tinnier vivid/- icy/icier clean/cleaner glittery/- edgy/edgier biting/- hissy/- metallic/-',
    ('bright', 'down'): 'dark/darker dull/duller muffled/- muted/- mellow/mellower soft/softer smooth/smoother murky/murkier dim/dimmer muddy/muddier woolly/- velvety/- shadowy/- dusky/- foggy/foggier smoky/smokier rounded/- blurry/blurrier subdued/- nocturnal/-',
    ('space', 'up'): 'spacious/- roomy/roomier echoey/- reverby/- wet/wetter deep/deeper dreamy/dreamier big/bigger huge/- vast/vaster distant/- ambient/- wide/wider airy/airier cavernous/- atmospheric/- open/- floaty/floatier epic/- hazy/hazier spacey/spacier ethereal/- cosmic/- immersive/- expansive/- cinematic/-',
    ('space', 'down'): 'dry/drier tight/tighter close/closer intimate/- direct/- flat/flatter small/smaller narrow/narrower compact/- upfront/- cramped/- boxy/boxier near/nearer contained/- plain/plainer',
    ('drums', 'up'): 'busy/busier complex/- energetic/- lively/livelier dense/denser driving/- intense/- intricate/- hectic/- active/- funky/funkier punchy/punchier frantic/- rhythmic/- percussive/- groovy/groovier detailed/- wild/wilder bouncy/bouncier restless/- danceable/-',
    ('drums', 'down'): 'calm/calmer simple/simpler sparse/sparser minimal/- chilled/- relaxed/- gentle/gentler laid-back/- quiet/quieter restrained/- basic/- empty/emptier peaceful/- easygoing/- uncluttered/- steady/steadier bare/barer straightforward/- understated/- lazy/lazier spare/- light/lighter',
    ('mood', 'up'): 'happy/happier warm/warmer cheerful/- joyful/- uplifting/- hopeful/- sunny/sunnier positive/- optimistic/- sweet/sweeter cheery/cheerier friendly/friendlier playful/- tender/- romantic/- blissful/- merry/merrier feelgood/- heartwarming/- jolly/jollier comforting/- welcoming/- upbeat/- fun/- summery/- content/- delightful/- loving/- euphoric/- triumphant/-',
    ('mood', 'down'): 'sad/sadder melancholic/- melancholy/- gloomy/gloomier moody/moodier depressing/- heartbroken/- emotional/- tragic/- blue/bluer lonely/lonelier wistful/- sombre/- somber/- bittersweet/- mournful/- tearful/- brooding/- haunting/- serious/- cold/colder nostalgic/- bleak/bleaker grim/grimmer sorrowful/- miserable/- ominous/- sinister/- dramatic/- pensive/- downbeat/- grey/- dreary/drearier tense/- mysterious/- longing/-',
}
ADJECTIVES['pump', 'up'] = 'pumping/- throbbing/- pulsing/- pulsating/- heaving/- pumpy/pumpier'
# Things there can be more or less of. The second list turns the meaning round.
AMOUNTS = {
    'tempo': (['speed', 'pace', 'tempo', 'bpm', 'velocity'], []),
    'bright': (['treble', 'top end', 'high end', 'highs', 'sparkle', 'clarity', 'brightness', 'shine', 'crispness', 'edge', 'bite', 'high frequencies', 'glitter', 'definition'], ['darkness', 'muffle', 'mud', 'fog', 'softness']),
    'space': (['reverb', 'echo', 'space', 'room', 'delay', 'atmosphere', 'ambience', 'depth', 'echoes', 'width', 'verb', 'air around it', 'distance'], ['dryness', 'closeness']),
    'drums': (['drum hits', 'activity in the drums', 'rhythm', 'groove', 'going on in the drums', 'drum notes', 'complexity in the beat', 'movement in the drums', 'action', 'energy in the beat', 'fills', 'syncopation', 'bounce'], ['calm', 'simplicity', 'breathing room in the drums', 'gaps in the drums']),
    'pump': (['pump', 'sidechain', 'pumping', 'ducking', 'pulse', 'throb', 'sidechaining', 'push and pull', 'breathing', 'dip on the kick'], []),
    'mood': (['happiness', 'warmth', 'joy', 'hope', 'sunshine', 'positivity', 'cheer', 'love', 'major chords', 'good vibes'], ['sadness', 'melancholy', 'gloom', 'heartbreak', 'emotion', 'minor chords', 'drama', 'moodiness', 'tears', 'pain', 'longing']),
}
# Whole things people say.
SAYINGS = {
    ('tempo', 'up'): ['speed up', 'speed it up', 'pick up the pace', 'hurry up', 'hurry it along', 'step on it', 'raise the tempo', 'increase the tempo', 'bring the tempo up', 'tempo up', 'push the tempo', 'bump up the bpm', 'get a move on', 'go quicker', 'play it at double pace', 'this drags', "it's dragging", 'this is so slow', 'put your foot down', 'accelerate', 'more bpm', 'up the tempo', 'kick up the speed', "it's sluggish", 'move faster', 'get it moving', 'crank the tempo', 'quicken it', 'give it more pace', 'race'],
    ('tempo', 'down'): ['slow down', 'slow it down', 'slow it', 'take it slower', 'lower the tempo', 'decrease the tempo', 'bring the tempo down', 'drop the tempo', 'reduce the speed', 'ease the pace', 'pull the tempo back', 'go slower', 'less bpm', 'you are rushing', "it's rushing", 'this is racing', 'half speed', 'what is the hurry', 'decelerate', 'take your time', 'put the brakes on', 'hold back the pace', 'too rushed', "don't rush", 'slow the pace', 'cut the speed', 'bring the bpm down', 'let it drag a bit', 'slow the whole thing', 'tempo is too high'],
    ('bright', 'up'): ['open it up', 'open the filter', 'let some light in', 'brighten it up', 'brighten it', 'sharpen it up', 'take the blanket off', "it's muffled", 'it sounds muffled', 'it sounds muddy', 'it sounds dull', 'clear it up', 'let the highs through', 'turn up the treble', 'treble up', 'raise the highs', 'lift the filter', 'it sounds like it is behind a door', 'make it cut through', 'polish it', 'add some shimmer', 'turn the lights on', 'wake up the top end', 'crisp it up', 'i want to hear more detail', 'open the curtains', 'add some fizz', 'make it glisten', 'boost the high end', 'clean it up'],
    ('bright', 'down'): ['close the filter', 'filter it down', 'roll off the highs', 'cut the treble', 'turn down the treble', 'treble down', 'take the edge off', 'put a blanket over it', 'like it is behind a wall', 'like it is coming from another room', 'like hearing it through a door', "it's harsh", 'it sounds harsh', "it's piercing", 'it is hurting my ears', 'too sharp for my ears', 'round it off', 'dim the lights', 'darken it', 'dull it down', 'smooth out the highs', 'late night version', 'make it sound like it is under a pillow', 'low pass it', 'less sparkle', 'mellow it out', "it's tinny", "it's shrill", 'like an old radio in the next flat', 'submerge it', 'like it is deep under the sea', 'soften the sound', 'it is grating', 'lose the top end'],
    ('space', 'up'): ['add reverb', 'add some echo', 'more space please', 'put it in a cathedral', 'like a big hall', 'like a cave', 'like we are in a canyon', 'like a warehouse', 'like an arena', 'make it float', 'let it breathe', 'soak it in reverb', 'wash it out', 'send it into space', 'give it more room', 'like an empty swimming pool', 'make it sound far away', 'push it further away', 'spread it out', 'widen it', 'let it ring out', 'let it echo', 'turn up the reverb', 'reverb up', 'like floating in outer space', 'make it feel endless', 'bathe it in echo', 'as if in a temple', 'longer tails', 'like a dream', 'turn up the echo', 'i want it to bounce off the walls', 'make the room larger'],
    ('space', 'down'): ['remove the reverb', 'no reverb', 'no echo', 'cut the echo', 'kill the reverb', 'turn down the reverb', 'reverb down', 'take the echo off', 'too much echo', 'too much reverb', "it's washed out", 'like a small room', 'like a tiny studio', 'like they are right next to me', 'right in my face', 'dry it up', 'tighten it up', 'bring it nearer', 'pull it closer', 'less atmosphere', 'it echoes too much', 'like it is in a cupboard', 'turn down the echo', 'mop up the reverb', 'shrink the room', 'closer to me', "it's swimming in echo", 'too far away', 'stop the echo', 'make the room smaller', 'less hall'],
    ('drums', 'up'): ['more going on', 'fill it out', 'more drum hits', 'fill the gaps', 'spice up the beat', 'spice up the drums', 'the drums are boring', 'the beat is dull', 'the rhythm is too plain', 'add more hits', 'let the drummer loose', 'go wild on the drums', 'more rhythm please', 'make me dance', 'get people dancing', 'the drums need more', 'more notes in the drums', 'liven up the drums', 'jazz up the beat', 'more happening in the beat', 'double up the drums', 'work the drummer', 'keep the drums moving', 'the drums are too simple', 'the drums are too empty', 'more shuffle in the beat', 'get the drummer to do more', 'let the percussion run'],
    ('drums', 'down'): ['fewer drum hits', 'less going on', 'thin out the drums', 'strip the drums back', 'simplify the drums', 'simplify the beat', 'too many drums', 'the beat is cluttered', 'the drums are all over the place', 'the drums are too much', 'too much going on', 'clear some space in the drums', 'keep the beat simple', 'the rhythm is messy', 'tell the drummer to chill', 'tell the drummer to relax', 'less notes in the drums', 'give the drummer a rest', 'thin it out', 'calm the beat', 'the drummer is overplaying', 'let the drums breathe', 'pare the beat down', 'the percussion is frantic', 'too hectic', 'leave more gaps', 'cut some of the drum hits', 'the drums are distracting'],
    ('mood', 'up'): ['cheer up', 'cheer it up', 'lift the mood', 'lighten the mood', 'make people smile', 'this is too sad', 'put a smile on it', 'like a summer day', 'like the sun coming out', 'like falling in love', 'like a holiday', 'like the beach', 'like good news', "why so sad", 'no more sad chords', 'use happier chords', 'use major chords', 'make the chords warmer', 'give me good vibes', 'feel good', 'like spring', 'like a hug', "it's bumming me out", "it's a bit bleak", 'give us some hope', 'like winning', 'like a party with friends', 'brighten the mood', 'something for a sunny morning', 'like coming home'],
    ('mood', 'down'): ['make me cry', 'like a breakup', 'like a funeral', 'like a rainy night', 'like missing someone', 'like the end of a film', 'use sadder chords', 'use minor chords', 'make the chords darker', 'break my heart', "it's too cheerful", "it's too happy", 'too cheesy', 'like november', 'like walking home alone', 'like a goodbye', 'add some heartache', 'pull at my heartstrings', "i'm feeling down", 'i want to feel something', 'like winter', 'something for a lonely night', 'like losing someone', 'less cheerful chords', 'like a sad movie', 'something for when i miss her', 'bring the mood down', 'like the last day of summer', 'like a storm coming'],
    ('break', 'do'): ['breakdown', 'break', 'go to the break', 'play the breakdown', 'take it down to the break', 'jump to the break', 'breakdown please', 'cue the breakdown', 'go to the quiet bit', 'the quiet section', 'jump to the calm part', 'give me the break', 'time for a breakdown', 'move to the breakdown', 'the part without drums', 'fast forward to the break', 'break it down', 'go into the break'],
    ('drop', 'do'): ['drop it', 'drop', 'the drop', 'go to the drop', 'play the drop', 'jump to the drop', 'give me the drop', 'i want the drop', 'skip to the drop', 'bring on the drop', 'get to the drop', 'time for the drop', 'hit the drop', 'drop it now', 'cue the drop', 'take me to the drop', 'where is the drop', 'go to the big part', 'go to the best bit', 'move to the drop', 'fast forward to the drop', 'unleash the drop', 'make it drop'],
    ('new', 'do'): ['new track', 'next', 'next track', 'next song', 'skip this', 'skip this one', 'another one', 'another track', 'give me another', 'play another', 'a different song', 'something else', 'something different', 'change the track', 'change the song', 'i hate this one', 'not this one', 'try another', 'surprise me', 'play something new', 'new song', 'i am bored of this', 'move on', 'switch the track', 'bored now', 'random track', 'make a new one', 'a fresh one', 'write me another tune', 'i want a new track', "this one isn't for me", 'shuffle'],
    ('undo', 'do'): ['undo', 'undo it', 'take that back', 'go back', 'revert', 'revert that', 'never mind', 'nevermind', 'oops', 'cancel that', 'not like that', 'no, put it back', 'that was a mistake', 'i liked it before', 'i preferred it before', 'one step back', 'change it back', 'scrap that', "that's worse", 'undo the last thing', 'go back one', 'ctrl z', 'wrong, undo', "that wasn't what i meant", 'roll that back', 'no go back', 'ugh no, back'],
    ('reset', 'do'): ['reset', 'reset it', 'start again', 'start from scratch', 'back to the original', 'the original version', 'clear all my changes', 'undo all of it', 'undo everything', 'put everything back', 'back to normal', 'default settings', 'factory settings', 'restore everything', 'restore the original', 'how it was at the start', 'reset all the faders', 'as the band wrote it', 'forget all my changes', 'wipe my changes', 'return everything to normal', 'reset the sound', 'the way it was in the beginning', 'reset the mix'],
}
NOUNS = {
    'kick': ['kick', 'kick drum', 'bass drum', 'kicks', 'thump', 'thud', 'thumping', 'kickdrum', 'four on the floor'],
    'clap': ['clap', 'claps', 'handclap', 'hand claps', 'clapping sound', 'snare', 'snares', 'snaps', 'snare drum', 'finger snaps'],
    'hats': ['hats', 'hi-hats', 'hi hats', 'hihats', 'hihat', 'hat', 'cymbals', 'cymbal', 'high hats', 'shaker', 'shakers', 'tss tss', 'ticking', 'ticking sound', 'hi-hat', 'sizzle'],
    'hands': ['hand drums', 'hand drum', 'congas', 'conga', 'bongo', 'bongos', 'bongos', 'bongo drums', 'hand percussion', 'djembe', 'tribal drums', 'tom toms', 'tabla', 'wooden drums', 'african drums', 'little drums'],
    'bass': ['bass', 'bassline', 'bass line', 'low end', 'sub', 'lows', 'bottom end', 'sub bass', 'bass guitar', 'low notes', 'bass part', 'subs', 'low frequencies', 'bass player'],
    'chords': ['chords', 'piano', 'keys', 'keyboard', 'synth', 'synths', 'pads', 'pad', 'strings', 'organ', 'harmony', 'chord part', 'stabs', 'rhodes', 'synthesizer', 'piano chords', 'accordion', 'electric piano', 'backing chords', 'keyboards', 'harmonies'],
    'tune': ['tune', 'melody', 'lead', 'vocals', 'vocal', 'voice', 'singing', 'singer', 'topline', 'lead line', 'hook', 'humming', 'riff', 'main melody', 'lead synth', 'whistle', 'main tune', 'solo part', 'choir', 'oohs', 'plucks'],
    'yours': ['my notes', 'my part', 'my melody', 'my tune', 'what i made', 'the notes i added', 'my squares', 'what i tapped', 'my own notes', 'the bit i wrote', 'my pattern', 'the orange notes', 'my riff', 'my loop', 'the notes i put in', 'my own melody', 'my stuff'],
    'beat': ['drums', 'beat', 'drum kit', 'rhythm section', 'drum part', 'whole drum kit', 'percussion', 'drum track', 'drummer', 'all the drums', 'all the percussion', 'drum loop', 'beats'],
}
OWN = ('my ', 'what i', 'the ', 'all ')
VERBS = {
    'up': ['turn up {n}', 'turn {n} up', 'louder {b}', '{n} louder', 'more {b}', 'boost {n}', 'raise {n}', "i can't hear {n}", 'i can not hear {n}', '{n} is too quiet', '{n} should be louder', '{n} needs to be louder', 'bring {n} forward', 'push {n} up', 'increase {n}', 'bring up {n}', '{n} up', 'crank {n}', 'crank up {n}', 'i want more {b}', 'pump up {n}', 'emphasise {n}', 'emphasize {n}', 'give me more {b}', '{n} is getting lost', 'make {n} stand out', 'make {n} louder', 'heavier {b}', 'stronger {b}', 'bigger {b}', 'add more {b}', 'not enough {b}', '{n} is too soft', 'hear more of {n}', 'bump {n}', 'let me hear {n} better', '{n} is buried', 'amplify {n}', 'volume up on {n}', 'need more {b}', 'feature {n} more', 'fatter {b}', '{n} is weak', 'put {n} in front', '{n} could use some more volume', '{n} are too quiet', '{b} too quiet', '{n} are too soft', '{n} are getting lost'],
    'down': ['turn down {n}', 'turn {n} down', 'quieter {b}', '{n} quieter', 'less {b}', 'lower {n}', 'reduce {n}', '{n} is too loud', '{n} is overpowering', 'back off on {n}', 'tone {n} down', 'soften {n}', 'bring {n} down', 'ease off {n}', '{n} down', 'push {n} into the background', 'a little less {b}', 'decrease {n}', 'softer {b}', '{n} softer', 'pull {n} back', 'make {n} quieter', '{n} is too much', 'too much {b}', 'dial back {n}', 'dial {n} back', 'gentler {b}', 'go easy on {n}', '{n} should sit further back', 'not so much {b}', 'volume down on {n}', 'subtler {b}', '{n} is dominating', 'weaker {b}', '{n} is drowning out everything', '{n} is a bit much', 'turn {n} lower', '{n} should be quieter', 'keep {n} low', 'tame {n}', '{n} are too loud', '{n} are too loud', '{b} too loud', '{b} too loud', '{b} way too loud', '{n} are a bit much', '{n} are too much'],
    'off': ['no {b}', 'remove {n}', 'mute {n}', 'kill {n}', 'cut {n}', 'lose {n}', 'take out {n}', 'take {n} out', 'take {n} away', 'drop {n}', 'without {n}', 'turn off {n}', 'turn {n} off', 'silence {n}', 'stop {n}', 'get rid of {n}', '{n} off', 'ditch {n}', 'delete {n}', 'i hate {n}', "i don't want {n}", 'leave out {n}', 'leave {n} out', '{n} out', '{n} gone', 'cut {n} out', "i don't like {n}", 'pull {n}', 'pull out {n}', 'zero {b}', 'enough with {n}', '{n} has to go', 'switch off {n}', 'shut {n} up', 'shut off {n}', 'scrap {n}', 'throw out {n}', 'skip {n}', '{n} should stop', 'remove {n} completely', 'can do without {n}', 'make {n} disappear', 'hide {n}'],
    'on': ['bring back {n}', 'bring {n} back', 'unmute {n}', 'add {n} back', 'put {n} back', '{n} back in', 'turn {n} back on', '{n} on', 'i miss {n}', 'return {n}', 'restore {n}', 'let me hear {n} again', '{n} again', 'switch {n} back on', 'turn on {n}', 'bring {n} in again', '{n} back', 'get {n} back', 'let {n} back in', 'where did {n} go', 'have {n} play again', 'i want {n} back', 'reintroduce {n}', '{n} can come back', 'put {n} in again', 'start {n} again', 'drop {n} back in', 'bring in {n} again', 'what happened to {n}'],
    'only': ['only {n}', 'just {n}', 'solo {n}', 'nothing but {n}', '{n} only', 'mute everything except {n}', 'mute everything but {n}', 'everything off except {n}', 'isolate {n}', '{n} by itself', '{n} alone', '{n} on its own', 'strip it down to {n}', 'leave only {n}', 'just give me {n}', 'let me hear just {n}', 'only play {n}', 'i only want {n}', '{n} and nothing else', 'cut everything but {n}', 'take everything out except {n}', 'silence everyone except {n}', 'everybody stop except {n}', '{n} solo', 'keep only {n}', 'just leave {n}', 'only {n} playing', 'all by itself, {n}', 'just {b}', 'just {b}', 'only {b}', 'solo {b}', '{b} only', '{b} alone'],
}
LITTLE = ['a bit', 'a little', 'slightly', 'a touch', 'a tad', 'a hair', 'somewhat', 'just a little', 'a little bit', 'a smidge', 'a notch', 'a fraction', 'ever so slightly', 'kind of', 'marginally', 'a shade']
LOTS = ['a lot', 'much', 'way', 'really', 'super', 'very', 'so much', 'completely', 'massively', 'far', 'extremely', 'seriously', 'heaps', 'insanely', 'tons', 'loads', 'dramatically', 'crazy', 'totally', 'proper', 'even', 'hugely']
AFTER_LITTLE = ['a bit', 'a little', 'slightly', 'a touch', 'a tad', 'just a bit', 'a little bit', 'a notch', 'ever so slightly', 'just a touch', 'by a hair', 'a smidge', 'a few notches']
AFTER_LOTS = ['a lot', 'loads', 'by a lot', 'as much as you can', 'all the way', 'massively', 'to the max', 'big time', 'way more', 'completely', 'as far as it goes', 'right up', 'tons', 'dramatically']

INSTRUMENTS = 'guitar violin saxophone sax trumpet flute banjo sitar cello harp clarinet oboe harmonica ukulele trombone bagpipes xylophone marimba theremin mandolin tuba horn accordion solo rapper choir orchestra kazoo bell gong triangle turntable siren dog drum-machine steel-drum glockenspiel didgeridoo'.split()
GENRES = 'jazz rock metal reggae classical country punk hip-hop rap trap dubstep blues disco folk salsa bossa-nova opera k-pop bhangra bollywood gospel ska grunge funk soul techno trance psytrance ambient lofi drill garage amapiano afrobeats reggaeton swing waltz polka jungle flamenco'.split()
PEOPLE = 'drake|taylor swift|the beatles|daft punk|mozart|adele|ar rahman|kanye|bad bunny|queen|abba|radiohead|eminem|rihanna|arijit singh|bach|michael jackson|coldplay|fred again|bicep|nirvana|billie eilish|the weeknd|prince|bob marley|skrillex|deadmau5|elvis|lata mangeshkar|metallica'.split('|')
KEYS = 'c d e f g a b c-sharp f-sharp b-flat e-flat a-flat'.split()
OUTSIDE = ['add {i}', 'add a {i}', 'can we have a {i}', 'put a {i} on it', 'bring in a {i}', 'i want a {i} solo', '{i} please', 'more {i}', 'give me some {i}', 'where is the {i}', 'replace the piano with a {i}',
    'play some {g}', 'make it {g}', 'turn it into {g}', 'make it sound like {g}', 'i want {g}', 'can you do {g}', 'a {g} version', 'more like {g}', 'switch to {g}',
    'play {p}', 'play something by {p}', 'make it sound like {p}', 'in the style of {p}', 'do you know {p}', 'put on {p}', 'remix {p}',
    'change the key to {k}', 'play it in {k} major', 'play it in {k} minor', 'what key is it', 'transpose it to {k}', 'move it up an octave', 'move it down a semitone', 'pitch it up', 'change the scale', 'modulate to {k}',
    'hi', 'hey', 'hello there', 'how are you', 'good morning', 'thank you', 'thanks a lot', 'nice', 'cool', 'wow', 'lovely', 'this is great', 'i like it', 'amazing work', 'ok', 'yes', 'no', 'lol', 'haha', 'good job', 'sounds good', 'perfect', 'love it', 'you are great',
    'what is this', 'who are you', 'how does it work', 'what can you do', 'help', 'are you a robot', 'are you real', 'who built this', 'what is your name', 'why is it playing this', 'how many tracks are there', 'what are the orange things', 'what song is this', 'is this copyrighted', 'can i use this in my video', 'how much does it cost', 'which chord is this', 'tell me a joke', 'what time is it', 'when does it end', 'is it going to rain', 'who won the match', 'what does this button do', 'tell me about yourself', 'explain the chords',
    'write me an email', 'book a flight', 'translate this', 'open the door', 'turn on the tv', 'call my mum', 'find me a restaurant', 'set an alarm', 'what is two plus two', 'write some code', 'search the web', 'buy milk', 'show me a cat', 'remind me tomorrow', 'close the window', 'turn off the wifi', 'order some food',
    'download this', 'save it', 'export it as mp3', 'share this', 'give me the file', 'record this', 'send me the link', 'print it', 'upload it to spotify', 'send this to my mum', 'bookmark it', 'make it my ringtone', 'put it on my phone', 'can i keep this',
    'add lyrics', 'sing about love', 'say my name', 'write words for it', 'add a rap verse', 'sing in hindi', 'talk to me', 'say hello', 'autotune it', 'make the singer say something', 'read this out', 'use my voice',
    'make it 3/4', 'in 7/8 time', 'triplets', 'swing it', 'more swing', 'straighten the swing', 'odd time signature', 'play it backwards', 'loop this bit', 'make it longer', 'make it two minutes long', 'stop after this', 'fade out at the end', 'add a second drop', 'crossfade into the next', 'scratch it', 'compress it', 'add distortion', 'chop it up', 'glitch it',
    'make everything louder', 'turn the volume up', 'turn it down, my neighbours are asleep', 'it is too quiet', 'master volume up', 'louder overall', 'turn up the volume', 'volume down',
    'asdf', 'fghj', 'aaaa', 'blah blah', 'test', 'testing 123', 'qwe', 'jkl', 'zxcv', 'hmm', '...', '???', 'foo bar', 'lorem ipsum', 'xyz', 'sdfsdf', 'ajsdkl', 'umm', '1', 'a']
# Questions and orders about anything at all, so that a word it has never met is not taken for a wish about the sound.
THINGS = 'weather|news|score|time|date|bus|train|traffic|recipe|dinner|coffee|football|cricket|government|president|capital of france|price of gold|stock market|homework|maths|dog|cat|baby|car|phone|battery|internet|password|email|calendar|meeting|holiday|flight|hotel|passport|doctor|medicine|exam|job|salary|rent|house|kitchen|garden|tree|river|mountain|ocean|moon|planet|robot|computer|laptop|printer|camera|picture|video|movie|book|poem|story|joke|game|chess|dragon|dinosaur|pizza|sandwich|banana|umbrella|shoes|jacket|colour of the sky|meaning of life|population of india|speed of light|light in the kitchen|tv|fridge|heating|alarm|timer|shop|bank|school|office|road|map|address|name of this artist|label|company|website|page|button|browser|screen|mouse|keyboard shortcut|licence|copyright|ticket|festival|concert|dj|crowd|neighbour|friend|mother|teacher|king|language|word|sentence|number|colour'.split('|')
ASKS = ['what is the {x}', "what's the {x}", 'whats the {x} today', 'where is the {x}', 'who is the {x}', 'when is the {x}', 'how is the {x}', 'why is the {x} like that', 'tell me about the {x}', 'show me the {x}', 'show me a {x}', 'do you like the {x}', 'do you have a {x}', 'find a {x}', 'buy a {x}', 'open the {x}', 'close the {x}', 'draw a {x}', 'write a {x}', 'how much is the {x}', 'how do i fix my {x}', 'can you help with my {x}', 'is there a {x}', 'what do you think about the {x}', 'explain the {x}', 'i need a {x}', 'i lost my {x}', 'my {x} is broken', 'send me a {x}', '{x}', 'give me a {x}', 'call the {x}', 'read the {x}', 'order a {x}', 'which {x} is best', 'who made the {x}', 'is the {x} free', 'are you a {x}', 'look up the {x}', 'change the {x}', 'turn off the {x}', 'turn on the {x}', 'in {x}']
# What is asked to stay as it is. None of it is a move.
KEEP = ['but keep {n}', 'but leave {n} alone', "but don't touch {n}", 'keep {n} as it is', 'leave {n} as it is', 'without changing {n}', '{n} is fine', 'but not {n}', 'but {n} can stay', 'i like {n} though', "{n} is good, don't change it"]
KEEP_ADJ = ['but not {a}', "but don't make it {a}", 'without making it {a}', 'not {a} though', 'but not too {a}']
JOINS = [' and ', ', ', ' and ', ', ', ' but ', ' then ', ' + ', '. ', ' with ', ', and ', ' plus ', ' & ', ' and also ', '; ', ' while you ', ' and then ', ' ']
BEFORE = ['', '', '', '', '', '', '', '', 'please ', 'can you ', 'could you ', 'can we ', 'i want you to ', "let's ", 'hey, ', 'ok ', 'now ', 'ok now ', 'maybe ', 'just ', 'try to ', 'i would like you to ', 'would you ', 'go on, ', 'hey band, ', 'um ', 'so ', 'yo ', 'pls ', 'actually ', 'alright, ', 'hmm ', 'and now ', 'guys, ', 'how about you ', 'i think you should ', 'it would be nice if you could ']
AFTER = ['', '', '', '', '', '', '', '', '', ' please', ' pls', ' thanks', ' now', '!', '!!', '?', '.', ' for me', ' if you can', ' ok', ' for a bit', ' a sec', ' :)', ' thx', ' from here', ' mate', ' for the next part', ' and see how it sounds']


CARRIERS = {'pump': ['sound', 'mix', 'feel', 'groove', 'bass', 'chords'], 'tempo': ['tempo', 'pace', 'speed', 'bpm', 'version'], 'bright': ['sound', 'tone', 'mix', 'version', 'colour', 'highs'], 'space': ['sound', 'mix', 'room', 'version', 'space', 'feel'], 'drums': ['drums', 'beat', 'percussion', 'rhythm', 'groove', 'drumming', 'drum pattern'], 'mood': ['chords', 'mood', 'music', 'harmony', 'feeling', 'version', 'vibe', 'song']}
# Asking for energy, or for rest.
ENERGY = [['more energy', 'hype it up', 'go harder', 'bring the energy', 'turn it up a notch', 'make it more exciting', 'get the party started', 'peak time', 'make it bang', 'full power', 'give it some life', 'raise the energy', 'energise it', 'go off', 'make it hit harder', 'club version', 'festival mode'],
    ['chill', 'chill out', 'chill it out', 'less energy', 'wind it down', 'something to fall asleep to', 'background music', 'study music', 'bedtime version', 'take the energy down', 'something relaxing', 'for a quiet evening', 'music to work to', 'make it chill', 'cool it', 'settle it down', 'sunday morning']]
MORE = {}
for line in open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sayings.txt')):
    if line.strip() and not line.startswith('#'): what, ways = line.rstrip('\n').split(': ', 1); MORE[what] = ways.split(' | ')
WAY = {'+': 'up', '-': 'down', '0': 'off', '1': 'on', '!': 'only'}
BUSY = ['bassBusy', 'chordsBusy', 'tuneBusy']
for t in DIALS:
    if t in BUSY: continue
    for w in '+-': SAYINGS.setdefault((t, WAY[w]), []).extend(MORE[t + w])
for a in ACTIONS:
    if a in MORE: SAYINGS.setdefault((a, 'do'), []).extend(MORE[a])
for w in WAY: VERBS[WAY[w]] += MORE['voice' + w]
OUTSIDE += MORE['outside']; BEFORE += [b + ' ' for b in MORE['before']]; AFTER += [' ' + x for x in MORE['after']] + MORE['after close']
ENERGY[0] += MORE['energy+']; ENERGY[1] += MORE['energy-']
PAIRS = [(text, WAY[p[4]], WAY[p[5]]) for p in MORE if re.match('pair[^ ]', p) for text in MORE[p]]
HEARD = [(f'{p}Sound', way, text) for p, kinds in (('bass', ('round', 'gliding', 'rolling')), ('chords', ('piano', 'saws', 'reeds')), ('tune', ('voice', 'square', 'pluck'))) for way, kind in zip(SOUND_WAYS[1:], kinds) for text in MORE[f'sound {p} {kind}']]

# The scenes: a set of moves, and what calls for it.
SCENES = []
for p in MORE:
    if p.startswith('scene ') and p != 'scene says':
        moves = {m.rstrip('.*')[:-1]: (WAY[m.rstrip('.*')[-1]], {'.': 'little', '*': 'lots'}.get(m[-1], 'plain')) for m in p.split()[1:]}
        SCENES.append((moves, MORE[p]))
# The older sayings of this kind named a mood and nothing else. They are scenes too.
for way, also in (('up', {'bright': ('up', 'plain')}), ('down', {'bright': ('down', 'plain'), 'space': ('up', 'plain')})):
    old = [s for s in SAYINGS['mood', way] if s.startswith('like ')]; SAYINGS['mood', way] = [s for s in SAYINGS['mood', way] if s not in old]
    SCENES.append(({'mood': (way, 'plain'), **also}, [s[5:] for s in old]))

# Words that carry a move are wrapped in two marks that name its target. They are taken out again once the request is whole.
OPEN, CLOSE = 0xE100, 0xE200
def mark(text, targets, key=None):
    """Marks the key words in a clause, or all of it where no word stands out."""
    at = text.find(key) if key else 0
    if at < 0: at, key = 0, None
    end = at + len(key) if key else len(text)
    o, c = ''.join(chr(OPEN + TARGETS.index(t)) for t in targets), ''.join(chr(CLOSE + TARGETS.index(t)) for t in targets)
    return text[:at] + o + text[at:end] + c + text[end:]
def unmark(text):
    """The words as they are typed, and for each move the letters of the text, apostrophes left out, that carry it."""
    clean, spans, at = [], {}, {}
    for c in text:
        n = ord(c)
        if OPEN <= n < CLOSE: at[n - OPEN] = len(clean)
        elif CLOSE <= n < CLOSE + 0x100:
            if n - CLOSE in at: spans[TARGETS[n - CLOSE]] = (at.pop(n - CLOSE), len(clean))
        else: clean.append(c)
    return ''.join(clean), spans


def name(rng, voice):
    """A voice the way a sentence uses it: with "the", and without."""
    n = rng.choice(NOUNS[voice])
    return (n if n.startswith(OWN) or rng.random() < 0.3 else 'the ' + n), n


def adjective(rng, target, way):
    plain, more = rng.choice(ADJECTIVES[target, way].split()).split('/')
    return plain.replace('laid-back', 'laid back'), ('more ' + plain.replace('laid-back', 'laid back') if more == '-' else more)


def dial(rng, target, way):
    """A clause that turns a dial, and how far."""
    text, size, key = plain_dial(rng, target, way); return mark(text, [target], key), size
def plain_dial(rng, target, way):
    size, r = rng.choices(SIZES, [2, 6, 2])[0], rng.random()
    if (target, way) == ('tempo', 'to'):
        n = rng.randint(85, 155)
        return rng.choice([f'{n} bpm', f'set the tempo to {n}', f'{n}', f'tempo {n}', f'make it {n} bpm', f'go to {n}', f'{n} beats per minute', f'{n} beats a minute', f'at {n} bpm', f'change the bpm to {n}', f'play it at {n}', f'put it at {n}', f'tempo to {n}', f'bpm {n}', f'{n}bpm', f'try {n} bpm', f'try it at {n}', f'how about {n}', f'go with {n}', f'{n} please', *[f'make it {n}'] * 6, *[f'{n}'] * 2, f'set it to {n}', f'can you do {n}', f'could we do {n}', f'bring it to {n}', f'do {n}', f'let us try {n}', f'take it to {n}', f'speed it up to {n}', f'slow it down to {n}', f'i want {n} bpm', f'bring it up to {n}', f'drop it to {n} bpm', f'make the tempo {n}', f'around {n} bpm', f'exactly {n}']), 'plain', str(n)
    if target in BUSY: return busy(rng, target[:-4], way)
    known = (target, way) in ADJECTIVES; other = {'up': 'down', 'down': 'up'}[way]
    if r < 0.42 and known:
        plain, more = adjective(rng, target, way)
        mod = {'little': rng.choice(LITTLE) + ' ', 'plain': '', 'lots': rng.choice(LOTS) + ' '}[size]
        if size != 'plain' and rng.random() < 0.35:
            tail = ' ' + rng.choice(AFTER_LITTLE if size == 'little' else AFTER_LOTS); mod = ''
        else: tail = ''
        word = mod + (more if rng.random() < 0.8 else plain) + tail
        return rng.choice(['{}', '{}', '{}', 'make it {}', 'make it {}', 'make it sound {}', 'i want it {}', 'it should be {}', 'could it be {}', 'something {}', 'can it be {}', 'it needs to be {}', 'make this {}', 'make the whole thing {}', 'go {}', 'feel {}', 'i am after something {}', 'a {} feel', 'a {} vibe', 'give it a {} feeling', 'sounding {}', 'get {}', 'make it feel {}']).format(word), size, plain if plain in word else more
    if r < 0.47 and known:
        # A feel said of a thing: "simpler drums", "a warmer sound".
        plain, more = adjective(rng, target, way); word = more if rng.random() < 0.8 else plain; mod = {'little': rng.choice(LITTLE) + ' ', 'plain': '', 'lots': rng.choice(LOTS) + ' '}[size]
        return rng.choice(['{}', '{}', 'a {}', 'some {}', 'with {}', 'i want {}', 'give me {}', 'try {}', 'how about {}', 'go for {}']).format(mod + word + ' ' + rng.choice(CARRIERS[target])), size, plain if plain in word else more
    if r < 0.57 and (target, other) in ADJECTIVES:
        # "Too much of one" is a wish for the other.
        plain, more = adjective(rng, target, other)
        return rng.choice(['too {p}', "it's too {p}", 'its too {p}', 'it is too {p}', 'this is too {p}', 'way too {p}', "it's a bit too {p}", 'less {p}', 'not so {p}', 'not so {p}', 'not as {p}', 'not too {p}', 'make it less {p}', "it's so {p}", 'sounds too {p}', 'a little less {p}', 'much less {p}', 'stop being so {p}', 'it feels too {p}', 'make it not so {p}', "i don't like how {p} it is"]).format(p=plain), 'plain', plain
    if r < 0.70 and target in AMOUNTS:
        straight, turned = AMOUNTS[target]
        thing = rng.choice(straight if rng.random() < 0.75 or not turned else turned)
        more = (way == 'up') == (thing in straight)
        mod = {'little': rng.choice(['a bit ', 'a little ', 'slightly ', 'a touch ', 'a tad ']), 'plain': '', 'lots': rng.choice(['a lot ', 'much ', 'way ', 'loads ', 'so much ', 'far '])}[size]
        if target == 'tempo': return rng.choice(['turn up the {t}', 'increase the {t}', '{t} up', 'raise the {t}', 'push the {t}', 'higher {t}', 'more {t}'] if more else ['turn down the {t}', 'decrease the {t}', '{t} down', 'lower the {t}', 'reduce the {t}', 'lower {t}', 'less {t}']).format(t=thing), 'plain', thing
        form = rng.choice(['{m}more {t}', 'add {m}more {t}', 'lots of {t}', 'loads of {t}', 'tons of {t}', 'heaps of {t}', 'a load of {t}', 'lots and lots of {t}', 'i want {m}more {t}', 'turn up the {t}', 'needs {m}more {t}', 'give it {m}more {t}', 'more {t}', 'not enough {t}', 'add some {t}', 'increase the {t}', 'some {t} would be nice', 'it needs {t}'] if more else ['{m}less {t}', 'with {m}less {t}', 'reduce the {t}', 'take out some {t}', 'turn down the {t}', 'less {t}', 'too much {t}', 'cut down the {t}', 'cut the {t}', 'without so much {t}', 'i want {m}less {t}', 'enough {t}'])
        return form.format(m=mod, t=thing), size if '{m}' in form else 'plain', thing
    s = rng.choice(SAYINGS[target, way])
    if size != 'plain' and rng.random() < 0.6: return s + ' ' + rng.choice(AFTER_LITTLE if size == 'little' else AFTER_LOTS), size, s
    return s, 'plain', s


def busy(rng, voice, way):
    """More or fewer notes for one player. Of a drum it is said of all the drums."""
    n, b = name(rng, voice); text = rng.choice(MORE['busy+' if way == 'up' else 'busy-']).format(n=n, b=b); size = 'plain'
    if rng.random() < 0.25:
        size = rng.choice(['little', 'lots'])
        if re.match('busier|simpler|calmer|sparser|denser|more|fewer|less|fancier|wilder', text): text = rng.choice(['a bit ', 'slightly ', 'a little '] if size == 'little' else ['much ', 'way ', 'a lot ']) + text
        else: text += ' ' + rng.choice(AFTER_LITTLE if size == 'little' else AFTER_LOTS)
    return text, size, None


def voice(rng, voices, way):
    """A clause about one voice, or a few that share a verb."""
    names = [name(rng, v) for v in voices]; marked = [[mark(n[i], [v], n[1]) for i in (0, 1)] for n, v in zip(names, voices)]
    join = lambda i: marked[0][i] if len(names) == 1 else ', '.join(n[i] for n in marked[:-1]) + rng.choice([' and ', ' and ', ' & ', ' and also ', ' + ']) + marked[-1][i]
    if voices == ['hands'] and way == 'on' and rng.random() < 0.6: return rng.choice(MORE['hands join']).format(n=join(0), b=join(1)), 'plain'
    text = rng.choice(VERBS[way]).format(n=join(0), b=join(1))
    size = 'plain'
    if way in ('up', 'down') and rng.random() < 0.35:
        size = rng.choice(['little', 'lots'])
        if text.startswith(('louder', 'more', 'less', 'quieter', 'softer', 'heavier')) and rng.random() < 0.6: text = rng.choice(['a bit ', 'slightly ', 'a little ', 'a touch '] if size == 'little' else ['much ', 'way ', 'a lot ', 'loads ', 'so much ']) + text
        else: text += ' ' + rng.choice(AFTER_LITTLE if size == 'little' else AFTER_LOTS)
    return text, size


NAMED = re.compile(r'organ|harmonium|accordion|reeds?\b|supersaws?|super saws|saws?\b|synths?\b|piano|rhodes|pluck\w*|guitar|harp\b|banjo|sitar|lute|oud\b|strings|voice|sing\w*|sung|choir|vocal|humm\w*|square|whistl\w*|flute|round\w*|mellow|slid\w*|glid\w*|swoop\w*|rolling|rolls?\b|gallop\w*|driving|psytrance|trance|running|bubbl\w*|chugging')
def instrument(text):
    """The word for the instrument, where a request names one. In "swap the piano for an organ" it is the last of them, and before "instead of" it is the first."""
    ahead = re.split(r' instead| rather than', text)[0]; found = NAMED.findall(ahead)
    return found[-1] if found and text.count(found[-1]) == 1 else None
def sound(rng, free):
    """Another instrument for the bass, the chords or the tune."""
    if rng.random() < 0.28:
        t = rng.choice(free); v = t[:-5]; n, b = name(rng, v); return mark(rng.choice(MORE['sound other']).format(n=n, b=b), [t]), t, 'other'
    t, way, text = rng.choice([h for h in HEARD if h[0] in free]); return mark(text, [t], instrument(text)), t, way


PLAYING = ['kick', 'clap', 'hats', 'hands', 'bass', 'chords', 'tune', 'beat']
DRUMS = ('kick', 'clap', 'hats', 'hands')
def roll(rng):
    """A new part for a player or for everyone, and parts that are to be kept."""
    pick = lambda but=(): rng.choices([v for v in PLAYING if v not in but and not (v == 'beat' and set(but) & set(DRUMS)) and not ('beat' in but and v in DRUMS)], k=1)[0]
    r = rng.random(); a = rng.choice(['bass', 'chords', 'tune', 'beat', pick()]); (n, b) = name(rng, a); t = a + 'Roll'
    if r < 0.5: return mark(rng.choice(MORE['roll']).format(n=n, b=b), [t], b), {t: ('do', 'plain')}
    if r < 0.62: return mark(rng.choice(MORE['roll all']), ['allRoll']), {'allRoll': ('do', 'plain')}
    if r < 0.78: return mark(rng.choice(MORE['keep']).format(n=n, b=b), [t], b), {t: ('keep', 'plain')}
    o = pick((a,)); c, d = name(rng, o); u = o + 'Roll'; c, d = mark(c, [u], d), mark(d, [u])
    if r < 0.93: return rng.choice(MORE['roll keep']).format(a=mark(n, [t], b), b=mark(b, [t]), c=c, d=d), {t: ('do', 'plain'), u: ('keep', 'plain')}
    text = rng.choice(MORE['roll all keep']); cut = re.split(r'(\{[cd]\})', text, maxsplit=1)
    longest = max((0, 2), key=lambda i: len(cut[i])); cut[longest] = mark(cut[longest], ['allRoll'])
    return ''.join(cut).format(c=c, d=d), {'allRoll': ('do', 'plain'), u: ('keep', 'plain')}


def scene(rng):
    moves, calls = rng.choice(SCENES); call = rng.choice(calls)
    if rng.random() < 0.15 and call.startswith(('a ', 'an ', 'the ')): call = call.split(' ', 1)[1]
    form = rng.choice(MORE['scene says']); text = form.format(s=call); size = 'plain'
    return mark(text, [*moves, 'scene'], call), {**moves, 'scene': ('do', 'plain')}


def follow(rng):
    """What is said about the last change, which can be a little or a lot of it."""
    a, size, r = rng.choices(['more', 'less', 'flip'], [4, 4, 2.5])[0], 'plain', rng.random(); s = rng.choice(SAYINGS[a, 'do'])
    if a == 'more' and r < 0.3:
        size = 'little' if r < 0.17 else 'lots'; s = rng.choice(['a bit more', 'a little more', 'slightly more', 'a touch more', 'just a bit more', 'a tiny bit more', 'a tad more', 'one notch more', 'a little further', 'a bit further', 'a bit more of that', 'a little more of that', 'just a little more', 'a smidge more'] if size == 'little' else ['much more', 'a lot more', 'way more', 'loads more', 'so much more', 'even more', 'a lot more of that', 'much further', 'way further', 'all the way', 'as far as it goes', 'go all the way', 'max it out', 'to the max', 'tons more', 'far more'])
    if a == 'less' and r < 0.3:
        size = 'little' if r < 0.17 else 'lots'; s = rng.choice(['a bit less', 'a little less', 'slightly less', 'a touch less', 'just a bit less', 'a tad less', 'one notch less', 'a tiny bit less', 'a smidge less', 'a little less of that', 'a hair too much', 'a touch too much', 'slightly too much', 'just a little too much'] if size == 'little' else ['much less', 'a lot less', 'way less', 'far less', 'way too much', 'far too much', 'much too much', 'way too far', 'a lot less of that', 'that is way too much', "that's far too much", 'much too far'])
    return mark(s, [a]), {a: ('do', size)}


def spoil(rng, text):
    """Typing mistakes, lost apostrophes and capital letters."""
    if rng.random() < 0.5: text = text.replace("'", '')
    if rng.random() < 0.12: text = text.replace('-', ' ')
    if rng.random() < 0.22 and len(text) > 6:
        for _ in range(rng.choice([1, 1, 2])):
            i = rng.randrange(1, len(text) - 1); kind = rng.random()
            if not text[i].isalpha() or not text[i - 1].isalpha(): continue
            if kind < 0.3: text = text[:i] + text[i + 1:]
            elif kind < 0.6: text = text[:i] + text[i + 1] + text[i] + text[i + 2:] if text[i + 1].isalpha() or text[i + 1] == ' ' else text
            elif kind < 0.8: text = text[:i] + text[i] + text[i:]
            else: text = text[:i] + rng.choice('abcdefghijklmnopqrstuvwxyz') + text[i + 1:]
    return text


SHORT_VOICE = {
    'up': ['{n} up', 'more {n}', 'louder {n}', '{n} louder', '+{n}', 'big {n}', 'heavy {n}', 'loud {n}', '{n} harder', 'harder {n}', '{n} higher', '{n} too quiet', '{n} too quiet', 'not enough {n}'],
    'down': ['{n} down', 'less {n}', 'quiet {n}', '{n} quieter', 'soft {n}', 'quieter {n}', '{n} lower', '{n} softer', 'low {n}', '{n} too loud', '{n} too loud', 'too much {n}', '{n} way too loud'],
    'off': ['no {n}', '{n} off', '{n} out', '-{n}', 'minus {n}', 'without {n}', 'mute {n}', 'kill {n}', 'lose {n}', 'drop {n}', 'cut {n}', 'zero {n}', '{n} gone'],
    'on': ['{n} back', '{n} on', '{n} in', '{n} back in', '{n} again', 'unmute {n}'],
}
SHORT_ACTION = {'break': ['break', 'breakdown', 'to the break'], 'drop': ['drop', 'the drop', 'then drop'], 'new': ['next', 'skip', 'new one', 'another', 'different one', 'new'], 'undo': ['undo', 'back', 'revert', 'cancel'], 'reset': ['reset', 'start over', 'original', 'clear it']}
SHORT_SOUND = {('chordsSound', 'one'): ['piano chords', 'electric piano', 'rhodes'], ('chordsSound', 'two'): ['synth chords', 'supersaws', 'wide synths'], ('chordsSound', 'three'): ['organ', 'organ chords', 'accordion', 'harmonium'],
    ('tuneSound', 'one'): ['sung tune', 'vocal tune', 'voice lead'], ('tuneSound', 'two'): ['synth lead', 'synth tune', 'square lead'], ('tuneSound', 'three'): ['plucked tune', 'plucky lead', 'plucked strings'],
    ('bassSound', 'one'): ['round bass', 'rounder bass'], ('bassSound', 'two'): ['sliding bass', 'gliding bass'], ('bassSound', 'three'): ['rolling bass', 'galloping bass', 'driving bass']}
PLAIN = [t for t in DIALS if t not in BUSY]


def told(moves):
    """The voices that already have a move, with the drum kit and its four players kept apart."""
    taken = {v for v in moves if v in VOICES}
    return taken, [v for v in VOICES if v not in taken and not (v == 'beat' and taken & set(DRUMS)) and not ('beat' in taken and v in DRUMS)]


def terse(rng):
    """The way people type into a box: a few bare words, with commas or nothing between them."""
    moves, parts = {}, []
    for _ in range(rng.choices([1, 2, 3, 4], [4, 4, 3, 1])[0]):
        kind = rng.random()
        if kind < 0.42:
            free = [t for t in PLAIN if t not in moves]
            if not free: continue
            t, way = rng.choice(free), rng.choice(['up', 'down']); r = rng.random(); size = 'plain'
            if r < 0.75 and (t, way) in ADJECTIVES:
                plain, more = adjective(rng, t, way); key = more if rng.random() < 0.6 else plain; text = key
                if rng.random() < 0.2: size = rng.choice(['little', 'lots']); text = rng.choice(LITTLE if size == 'little' else LOTS) + ' ' + text
            else:
                straight, turned = AMOUNTS[t]; key = rng.choice(straight if rng.random() < 0.8 or not turned else turned)
                text = rng.choice(['more {}', '{} up', '+{}', 'extra {}'] if (way == 'up') == (key in straight) else ['less {}', '{} down', 'no {}', '-{}']).format(key)
            moves[t] = (way, size); text = mark(text, [t], key)
        elif kind < 0.74:
            free = told(moves)[1]
            if not free: continue
            v, way = rng.choice(free), rng.choices(['up', 'down', 'off', 'on'], [3, 3, 3, 1])[0]; n = rng.choice(NOUNS[v])
            form, size = rng.choice(SHORT_VOICE[way]), 'plain'
            if re.fullmatch('{n} (up|down|louder|quieter|softer|harder|higher|lower)', form) and rng.random() < 0.5:
                # "kick a bit quieter" is about the kick, and not about the drums.
                size = rng.choice(['little', 'little', 'lots']); how = rng.choice(LITTLE if size == 'little' else LOTS)
                form = form.replace('{n} ', '{n} ' + how + ' ') if rng.random() < 0.6 else form + ' ' + rng.choice(AFTER_LITTLE if size == 'little' else AFTER_LOTS)
            text = form.format(n=mark(n, [v])); moves[v] = (way, size)
        elif kind < 0.81:
            v, way = rng.choice(['bass', 'chords', 'tune']), rng.choice(['up', 'down']); t = v + 'Busy'
            if t in moves or v in moves: continue
            n = rng.choice(NOUNS[v]); text = mark(rng.choice(['busier {}', '{} busier', 'busy {}', 'more {} notes'] if way == 'up' else ['simpler {}', '{} simpler', 'simple {}', 'calmer {}', 'calm {}', 'sparse {}', 'fewer {} notes']).format(n), [t]); moves[t] = (way, 'plain')
        elif kind < 0.88:
            v = rng.choice(PLAYING); t = v + 'Roll'
            if t in moves or any(m.endswith('Roll') for m in moves) and v == 'beat': continue
            n = rng.choice(NOUNS[v]); way = 'keep' if any(w == 'do' for m, (w, _) in moves.items() if m.endswith('Roll')) and rng.random() < 0.5 else 'do'
            text = rng.choice(['keep {}', 'same {}', '{} stays', 'keep the {}'] if way == 'keep' else ['new {}', 'another {}', 'different {}', 'fresh {}', 'other {}', 'change {}', 'reroll {}']).format(mark(n, [t])); moves[t] = (way, 'plain')
        elif kind < 0.94:
            (t, way), texts = rng.choice(list(SHORT_SOUND.items()))
            if t in moves: continue
            text = mark(rng.choice(texts), [t]); moves[t] = (way, 'plain')
        else:
            if any(a in moves for a in ACTIONS): continue
            a = rng.choice(list(SHORT_ACTION)); text = mark(rng.choice(SHORT_ACTION[a]), [a]); moves[a] = ('do', 'plain')
        parts.append(text)
    if not parts: return terse(rng)
    text = rng.choices([', ', ' ', ' and ', '. ', ' / '], [6, 1.5, 2, 1, 0.5])[0].join(parts) if rng.random() < 0.7 else ', '.join(parts[:-1]) + (rng.choice([' and ', ' but ', ', and ']) if len(parts) > 1 else '') + parts[-1]
    return spoil(rng, text), tidy(moves), False


def tidy(moves):
    """A part that is kept says something only beside one that changes, or on its own. Beside any other wish it is left alone anyway."""
    others = [m for m, (w, _) in moves.items() if w != 'keep']
    return {m: w for m, w in moves.items() if w[0] != 'keep' or not others or any(o.endswith('Roll') for o in others)}


def cannot(rng):
    """Something a band could do and this one cannot: a change to single notes or to the order of things, or a change that has to wait."""
    fill = lambda t, v: t.format(n=name(rng, v)[0], b=name(rng, v)[1], i=rng.choice(INSTRUMENTS).replace('-', ' '), s=rng.choice(MORE['sounds']), f=rng.choice(MORE['effects']))
    r = rng.random()
    if r < 0.42: return fill(rng.choice(MORE['cannot']), rng.choice(VOICES))
    if r < 0.47: return fill(rng.choice(MORE['cannot sound']), rng.choice([*DRUMS, 'beat', 'yours']))
    if r < 0.52: return rng.choice(MORE['cannot yours'])
    if r < 0.72: return rng.choice(MORE['cannot all'])
    # A change that could be made now, but is asked for at another time.
    if rng.random() < 0.6: text = voice(rng, [rng.choice(VOICES)], rng.choice(['up', 'down', 'off', 'on', 'only']))[0]
    else:
        t = rng.choice(DIALS); text = dial(rng, t, rng.choice(['up', 'down']))[0]
    when = rng.choice(MORE['when']).format(k=rng.choice(['two', 'four', 'eight', 'sixteen', '2', '4', '8', '16', '32', 'a few', 'twelve']))
    return f'{text} {when}' if rng.random() < 0.75 else f'{when} {text}'


def request(rng):
    """One request: its words, its moves as {target: (way, size)}, whether it asks for something the band cannot do, and where in it each move is said."""
    text, moves, outside = whole(rng); text, spans = unmark(text)
    return text, moves, outside, {t: at for t, at in spans.items() if t in moves}


def whole(rng):
    if rng.random() < 0.22: return terse(rng)
    # A player and nothing about it is no wish yet.
    if rng.random() < 0.006: return spoil(rng, rng.choice(['', '', 'the ', 'um, ', 'about the ', 'what about the ']) + rng.choice(NOUNS[rng.choice(VOICES)]) + rng.choice(['', '', '', '?', '...', ' please'])), {}, False
    # One plain wish and nothing around it, which is how most people begin.
    if rng.random() < 0.05:
        t, way = ('tempo', 'to') if rng.random() < 0.25 else (rng.choice(VOICES), rng.choices(['up', 'down', 'off', 'on', 'only'], [3, 3, 2, 1, 1])[0])
        s, size = dial(rng, t, way) if t == 'tempo' else voice(rng, [t], way); return spoil(rng, s), {t: (way, size)}, False
    wrap = lambda s: spoil(rng, rng.choice(BEFORE) + s + rng.choice(AFTER)); alone = rng.random()
    # What is said about the last change, scenes and new parts mostly stand alone.
    if alone < 0.075:
        s, moves = follow(rng); return (spoil(rng, s) if rng.random() < 0.6 else wrap(s)), moves, False
    if alone < 0.19:
        s, moves = scene(rng)
        if rng.random() < 0.12:
            way = rng.choice(['up', 'down', 'off']); v = rng.choice(VOICES[:-2]); t, size = voice(rng, [v], way); s += rng.choice([', ', ' with ', ' and ', ', and ', ' but ']) + t; moves[v] = (way, size)
        return (spoil(rng, s) if rng.random() < 0.6 else wrap(s)), moves, False
    if alone < 0.28:
        s, moves = roll(rng)
        if rng.random() < 0.25:
            t = rng.choice(PLAIN); way = rng.choice(['up', 'down']); more, size = dial(rng, t, way); moves[t] = (way, size); s = s + rng.choice(JOINS[:-1]) + more if rng.random() < 0.6 else more + rng.choice(JOINS[:-1]) + s
        return wrap(s), tidy(moves), False
    if alone < 0.345:
        s, t, way = sound(rng, SOUNDS); moves = {t: (way, 'plain')}; r = rng.random()
        if r < 0.12: s2, u, way2 = sound(rng, [x for x in SOUNDS if x != t]); moves[u] = (way2, 'plain'); s += rng.choice(JOINS[:-1]) + s2
        elif r < 0.3: d = rng.choice(PLAIN); way2 = rng.choice(['up', 'down']); s2, size = dial(rng, d, way2); moves[d] = (way2, size); s = s + rng.choice(JOINS[:-1]) + s2 if rng.random() < 0.6 else s2 + rng.choice(JOINS[:-1]) + s
        elif r < 0.4: v = rng.choice(['kick', 'clap', 'hats', 'bass' if t != 'bassSound' else 'kick']); way2 = rng.choice(['up', 'down', 'off']); s2, size = voice(rng, [v], way2); moves[v] = (way2, size); s += rng.choice(JOINS[:-1]) + s2
        return wrap(s), moves, False
    moves, outside, r = {}, False, rng.random()
    clauses = []
    if rng.random() < 0.15:
        text = cannot(rng)
        if rng.random() < 0.8: return wrap(text), {}, True
        # The rest of the request can still be done.
        clauses.append(text); outside = True; r = 1.0 - rng.random() * 0.5
    if r < 0.17:
        outside = True
        s = rng.choice(ASKS).format(x=rng.choice(THINGS)) if rng.random() < 0.3 else rng.choice(OUTSIDE).format(i=rng.choice(INSTRUMENTS).replace('-', ' '), g=rng.choice(GENRES).replace('-', ' '), p=rng.choice(PEOPLE), k=rng.choice(KEYS).replace('-', ' '))
        clauses.append(s)
        if rng.random() < 0.8: return wrap(s), {}, True
    if r > 0.17 and r < 0.215:
        # Asking for energy or for rest, which is more than one dial.
        up = rng.random() < 0.5
        clauses.append(mark(rng.choice(ENERGY[0 if up else 1]), ['drums', 'bright']))
        for t in ('drums', 'bright'): moves[t] = ('up' if up else 'down', 'plain')
    part = len(clauses) and r > 0.5 and outside
    count = rng.choice([1, 1, 2]) if part else 0 if len(clauses) and rng.random() < 0.7 else rng.choices([1, 2, 3], [5, 3.4, 1.2])[0]
    for _ in range(count):
        kind = rng.random()
        if kind < 0.5:
            free = [t for t in PLAIN if t not in moves]
            if not free: continue
            t = rng.choice(free); way = 'to' if t == 'tempo' and rng.random() < 0.22 else rng.choice(['up', 'down'])
            s, size = dial(rng, t, way); moves[t] = (way, size)
        elif kind < 0.6:
            way, v = rng.choice(['up', 'down']), rng.choice(['bass', 'chords', 'tune', 'bass', 'chords', 'tune', 'beat', 'hats', 'kick', 'clap', 'hands']); t = v + 'Busy' if v in ('bass', 'chords', 'tune') else 'drums'
            if t in moves: continue
            s, size, _ = busy(rng, v, way); moves[t] = (way, size); s = mark(s, [t])
        elif kind < 0.9:
            taken, free = told(moves)
            if any(moves[v][0] == 'only' for v in taken): continue
            way = rng.choices(['up', 'down', 'off', 'on', 'only'], [3, 3, 3.2, 1.6, 1.8 if not taken else 0])[0]
            some = [rng.choice(free)] if free else []
            if some and rng.random() < 0.2:
                rest = [v for v in free if v != some[0] and v != 'beat' and some[0] != 'beat']
                if rest: some += rng.sample(rest, rng.choice([1, 1, 2]) if len(rest) > 1 else 1)
            if not some: continue
            s, size = voice(rng, some, way)
            for v in some: moves[v] = (way, size)
        else:
            if any(a in moves for a in ACTIONS) or (moves and rng.random() < 0.6): continue
            a = rng.choice(list(SHORT_ACTION)); s = mark(rng.choice(SAYINGS[a, 'do']), [a]); moves[a] = ('do', 'plain')
        clauses.append(s)
    if not any(m in VOICES + ACTIONS for m in moves) and rng.random() < 0.13:
        one, two = rng.sample(['beat', 'bass', 'chords', 'tune', 'yours'] if rng.random() < 0.15 else VOICES[:-1], 2)
        (a, b), (c, d), (text, w1, w2) = name(rng, one), name(rng, two), rng.choice(PAIRS)
        clauses.append(text.format(a=mark(a, [one], b), b=mark(b, [one]), c=mark(c, [two], d), d=mark(d, [two]))); moves[one], moves[two] = (w1, 'plain'), (w2, 'plain')
    if not clauses: return whole(rng)
    if part and rng.random() < 0.5: clauses.append(clauses.pop(0))
    free = [t for t in DIALS[:5] if t not in moves]
    if free and rng.random() < 0.05: clauses.append(rng.choice(MORE['stays ' + rng.choice(free)]))
    elif free and rng.random() < 0.05: clauses[0] = rng.choice(MORE['first ' + rng.choice(free)]) + ' ' + clauses[0]
    elif rng.random() < 0.09:
        if rng.random() < 0.6:
            free = [v for v in VOICES if v not in moves]
            if free and not any(w == 'only' for w, _ in moves.values()): clauses.append(rng.choice(KEEP).format(n=name(rng, rng.choice(free))[0]))
        else:
            free = [t for t in DIALS[:5] if t not in moves]
            if free: clauses.append(rng.choice(KEEP_ADJ).format(a=adjective(rng, rng.choice(free), rng.choice(['up', 'down']))[rng.randrange(2)]))
    text = clauses[0]
    for c in clauses[1:]: text += (' ' if c.startswith(('but', 'without', 'at the same')) else rng.choice(JOINS)) + c
    return wrap(text), moves, outside


if __name__ == '__main__':
    rng = random.Random(3)
    for _ in range(60):
        t, m, o, at = request(rng); print(f"{t:90s} {' '.join(f'{k}:{w}:{s}<{t[slice(*at.get(k, (0, 0)))]}>' for k, (w, s) in m.items())} {'OUTSIDE' if o else ''}")
