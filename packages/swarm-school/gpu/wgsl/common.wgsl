// What every program shares. The names in capitals are written by constants.ts from core/spec.ts, and the maths and
// the hash follow core/maths.ts and core/rng.ts line for line.

struct Shape {
  n: u32, points: u32, springs: u32, muscles: u32,
  inputs: u32,
  size: u32,        // numbers in a brain
  stride: u32,      // fours in a creature's state
  layered: u32,     // 1 for a network, 0 for a one-layer brain
  long: f32,        // body length
  start_x: f32,     // the centre's x at rest
  seed: u32,
  weights: u32,     // the first numbers of a brain, which a swarm varies. The scale of its senses is behind them
  own: u32,         // how many of the last senses have a scale of their own
  sees: u32,        // 1 for a creature that sees what stands in its way
  voices: u32,      // how many muscles its brain speaks to, one of each pair
  feet: u32,
  triangles: u32,
  paired: u32,      // 1 for a body with two sides
}

struct Body {
  weighs: array<vec4f, MOST_POINTS>,     // what a point weighs, and one over that
  ends: array<vec4u, MOST_SPRINGS>,      // the two points, and the muscle's number or NO_MUSCLE
  pull: array<vec4f, MOST_SPRINGS>,      // length at rest, how far the muscle moves it, how much the spring rubs and how stiff it is
  speaks: array<vec4u, MOST_SPRINGS>,    // for each muscle, which voice of the brain drives it, and 1 if it is on the far side
  mirror: array<vec4u, MIRRORS>,         // where each sense is felt on the other side, four to a row
  stands: array<vec4u, MOST_POINTS>,     // for each foot, which point it is
  corners: array<vec4i, MOST_TRIANGLES>, // three points of a triangle of bones, and which way round they lie
  beat: array<vec4f, MOST_BEATS>,        // the metronome, one row a tick: for the near side and for the far one
}

fn pcg(value: u32) -> u32 {
  let state = value * PCG_MULTIPLY + PCG_ADD;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * PCG_MIX;
  return (word >> 22u) ^ word;
}

// cos(2 pi u) for u from 0 to 1.
fn cosine_of_turn(u: f32) -> f32 {
  let z = abs(u - 0.5f) - 0.25f;
  let q = z * z;
  return z * (SINE_1 + q * (SINE_3 + q * (SINE_5 + q * (SINE_7 + q * (SINE_9 + q * SINE_11)))));
}

// tanh, held flat past 6. The language's own may overflow on some devices for a large input.
fn squash(value: f32) -> f32 {
  let x = clamp(value, -TANH_LIMIT, TANH_LIMIT);
  let q = x * x;
  let top = 1f + q * (TANH_TOP_1 + q * (TANH_TOP_2 + q * (TANH_TOP_3 + q * TANH_TOP_4)));
  let under = 1f + q * (TANH_UNDER_1 + q * (TANH_UNDER_2 + q * (TANH_UNDER_3 + q * TANH_UNDER_4)));
  return (x * top) / under;
}

// The natural logarithm of n / 2^24, for a whole number n from 1 to 2^24 - 1.
fn log_of_part(n: u32) -> f32 {
  let top = firstLeadingBit(n);
  var m = bitcast<f32>(((n << (23u - top)) & 0x7fffffu) | 0x3f800000u);
  var e = f32(i32(top) - 24);
  if (m > ROOT2) { m = m * 0.5f; e = e + 1f; }
  let s = (m - 1f) / (m + 1f);
  let q = s * s;
  return e * LN2 + s * (LOG_1 + q * (LOG_3 + q * (LOG_5 + q * (LOG_7 + q * LOG_9))));
}

fn pair_key(seed: u32, generation: u32, pair: u32) -> u32 { return pcg(pcg(seed + WEYL * generation) + pair); }

// One Gaussian number, by Box and Muller.
fn noise_at(key: u32, j: u32) -> f32 {
  let k = pcg(key + j);
  let n = ((pcg(k) >> 9u) << 1u) | 1u;
  let turn = f32(((pcg(k ^ SECOND) >> 9u) << 1u) | 1u) / 16777216f;
  return sqrt(-2f * log_of_part(n)) * cosine_of_turn(turn);
}
