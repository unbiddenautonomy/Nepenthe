/**
 * Every constant of the world, the brain and the learner. Nothing here is typed a second time: the twin reads this
 * file, and the shaders' constants are written from it. A change here makes every recorded run out of date.
 */
export const SPEC = {
  /** Raised when the arithmetic changes in a way that no number below shows. */
  edition: 3,

  world: {
    /** Seconds in a step, steps between two brain ticks, and steps in an episode, which is one walking test. A paw is so light that a longer step would shake it apart. */
    dt: 0.002, tick: 10, episode: 4000,
    gravity: 12,
    /** How stiff a bone is. */
    bone: 30000,
    /**
     * A muscle is as stiff as its length asks for: for each body length that it is set longer, it pulls this many times
     * the body's weight, times its own length in body lengths. How far it can be set is such that every muscle does the
     * same work in one pull, but never more than this share of its length.
     */
    muscle: 28.6, stroke: 0.0657, most: 0.4,
    /** How much of its length at rest a joint lets a muscle stretch or shrink before it stops like a bone. */
    range: 0.55,
    /** How much a muscle rubs along its length: the share of the speed between its ends that is lost in 0.004 seconds, shared out as in `rubOf`. */
    flesh: 0.02,
    /**
     * The share of the way to its signal that a muscle covers in a step, so it takes 0.038 seconds to answer.
     * With muscles that answer at once, evolution finds a buzz of 25 beats a second and not a gait. See exploits/.
     */
    answer: 0.05126966,
    /** Added to every spring's length so that nothing is divided by zero. */
    softening: 1e-4,
    topSpeed: 8,
  },

  /** The floor: a row of cells, each with a height at its left edge and a grip. It is flat as far as the pad's edge. */
  floor: {
    cell: 0.025, cells: 512, start: -1, pad: 0.4, grip: 1,
    /** A tilt in degrees at most, steps, a gap, and a patch of ice. Set so that a trained swarm stumbles and can learn on. */
    steepest: 10, riser: 0.02, tread: 0.3, gapAt: 0.6, gapCells: 3, gapDeep: 0.5, iceFrom: 0.6, iceTo: 0.8, iceGrip: 0.1,
  },

  /** What counts as a body. Points sit on the cells of a square grid, and a grid cell is as wide as a floor cell. */
  body: { grid: 16, fewestPoints: 3, mostPoints: 16, mostSprings: 40, mostOnAPoint: 10, shortest: 4, /** How high its hip is, as a share of its height. */ hip: 2 / 3,
    /** How thick a limb is, for a body as long as 1, and into how many squares a body is cut to measure its flesh. */
    limb: 0.08, sampled: 200,
    /** The least that a point weighs for each spring that ends in it, where 1 is an even share of the body. A lighter one would be shaken apart between two steps. */
    lightest: 0.09,
  },

  brain: {
    hidden: 16,
    /**
     * The metronome: a sine and a cosine, once a stride. A long leg swings more slowly than a short one, so its beat
     * follows the body: this many strides in the time in which its hip would fall by half its height. Walking dogs come
     * to 0.3. The longest beat a metronome has, in ticks, and how loud it is.
     */
    stride: 0.3, longest: 64, loud: 3,
    /** Speeds are scaled by this before the brain reads them. */
    feel: 0.5,
    /** The spread of a new network's numbers. A one-layer brain starts at zero. */
    start: 0.1,
  },

  /**
   * What a run is paid for. It earns the pace of an unhurried walk, a Froude number of 0.2, and no more for going faster.
   * What that cost its body is taken off as a share: the energy its muscles spend, how hard they hold, landings harder
   * than its own weight, a shaken body, hasty changes of mind, and feet that hit the floor at speed. How a walk looks is
   * never paid. See pay.ts.
   */
  pay: {
    pace: 0.2, /** Seconds over which its speed is evened out. */ even: 0.3,
    energy: 3.4, effort: 0.05, landing: 20, shake: 2, haste: 0.035, scuff: 20,
    /** How many times the body's weight one foot may carry before that wears it out. */
    bears: 0.9,
    /** A slow walk pays its costs over less way. Below this share of the pace they grow no further. */
    least: 0.25,
    /** The costs count from this generation on, and in full from the second. Before it can walk, all they teach is to lie still. */
    from: 20, full: 80,
    /** The most that they may come to for the middle one of a swarm. At 6, a body that walks at a high cost would rather have stood still. */
    most: 1.5,
  },

  /** A run that earns this share of all it could earn is a walk. */
  walk: 0.3,

  /**
   * The exam that a champion sits, which no swarm ever practises: how many starts it gets and how long each lasts, in
   * steps. It passes if this share of them ends on its feet, and if the middle one keeps up this share of the pace of
   * an unhurried walk. For the dog that is 25.6 body lengths.
   */
  exam: {
    starts: 64, steps: 10000, upright: 0.95, pace: 0.6,
  },

  /**
   * How far a start is from rest: the spread of the whole body's speed and of each point's own, both as shares of the
   * pace of an unhurried walk, so that a small creature is not shoved harder than a large one. Then how far its muscles
   * may be pulled. The exam shoves a body that hangs together. The hardest starts of a lesson are harder than that:
   * every joint gets a kick of its own, and every muscle is anywhere.
   */
  start: { lesson: { push: 0.45, stir: 0.3, pull: 1 }, exam: { push: 0.3, stir: 0.1, pull: 0 } },

  learner: {
    /** How many different starts the pairs of a swarm get in each generation. Each start is marked on its own, so that a hard one counts as much as an easy one. */
    starts: 16,
    /** So many of them are a creature that stands still, as every walk in the room begins. The others are on the move already. */
    standing: 2,
    /**
     * Every sense is brought to a middle of 0 and a spread of 1, as the champion of each generation feels it. This is how
     * much the newest walk counts for against all the walks before it, once there are enough of them, and the least
     * spread, squared, that a sense is taken to have.
     */
    senses: { newest: 0.1, least: 1e-4 },
    /** Simple random search: the spread of its noise, its step, and the least spread that the scores from one start are taken to have, as a share of the spread of all of them. */
    ars: { spread: 0.068, rate: 0.2, least: 0.25 },
    /**
     * The evolution strategy: the spread of its noise, then the step that Adam takes. A swarm smaller than fullStep
     * knows its way less well, so its step shrinks with the square root of its size.
     */
    es: { spread: 0.07, rate: 0.04, fullStep: 1024, beta1: 0.9, beta2: 0.999, tiny: 1e-8 },
    /** Blind guessing: how widely it guesses. */
    random: { spread: 0.5 },
  },
} as const;

/** Text with the keys in the order written above, so the same numbers always give the same text. */
export const specText = (): string => JSON.stringify(SPEC);

/** The numbers that sizes follow from. */
export const INPUTS_A_POINT = 4;
export const METRONOME = 2;
