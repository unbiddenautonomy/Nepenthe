/**
 * Every constant of the world, the brain and the learner. Nothing here is typed a second time: the twin reads this
 * file, and the shaders' constants are written from it. A change here makes every recorded run out of date.
 */
export const SPEC = {
  /** Raised when the arithmetic changes in a way that no number below shows. */
  edition: 2,

  world: {
    /** Seconds in a step, steps between two brain ticks, and steps in an episode, which is one walking test. */
    dt: 0.004, tick: 5, episode: 2000,
    gravity: 4.8,
    /** What is left of a point's velocity after a step: exp(-5 x 0.004). */
    drag: 0.9801986733067553,
    /** One stiffness for every spring, and how far a muscle's target length moves either way. */
    stiffness: 30000, stroke: 0.15,
    /**
     * The share of the way to its signal that a muscle covers in a step, so it takes about 0.04 seconds to answer.
     * With muscles that answer at once, evolution finds a buzz of 25 beats a second and not a gait. See exploits/.
     */
    answer: 0.1,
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
  body: { grid: 16, fewestPoints: 3, mostPoints: 16, mostSprings: 40, mostOnAPoint: 8, shortest: 4 },

  brain: {
    hidden: 16,
    /** The metronome: a sine and a cosine at each of these many beats a second. */
    beats: [1, 2],
    /** Speeds are scaled by this before the brain reads them. */
    feel: 0.5,
    /** The spread of a new network's numbers. A one-layer brain starts at zero. */
    start: 0.1,
  },

  /** Walking means moving this many body lengths in one episode. */
  walk: 10,

  /**
   * The exam that a champion sits, which no swarm ever practises: how many starts it gets and how long each lasts, in
   * steps. It passes if this share of them ends on its feet, and if the middle one gets this many body lengths away.
   */
  exam: {
    starts: 64, steps: 5000, upright: 0.9, lengths: 25,
    /** How far a start is from rest: the spread of the whole body's speed, and of each point's own. */
    push: 0.3, stir: 0.2,
  },

  learner: {
    /**
     * Every sense is brought to a middle of 0 and a spread of 1, as the champion of each generation feels it. This is how
     * much the newest walk counts for against all the walks before it, once there are enough of them, and the least
     * spread, squared, that a sense is taken to have.
     */
    senses: { newest: 0.1, least: 1e-4 },
    /** Simple random search: the spread of its noise, and its step. */
    ars: { spread: 0.07, rate: 0.2 },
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
export const METRONOME = SPEC.brain.beats.length * 2;
