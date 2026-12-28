// Runs many steps of the world in one call: one thread for each creature. Follows runnerFor() in core/sim.ts, in the
// same order. The idea of keeping a creature in a thread's own memory for many steps is from Gunaydin's
// "Single-kernel fusion for sequential fitness evaluation" (2026).
struct Call { first: u32, steps: u32, spare: vec2u }
@group(0) @binding(0) var<uniform> shape: Shape;
@group(0) @binding(1) var<uniform> body: Body;
@group(0) @binding(2) var<uniform> call: Call;
@group(0) @binding(3) var<storage, read> ground: array<vec4f>;      // for each cell: height, rise, and its normal. Then 1 - grip, in fours
@group(0) @binding(4) var<storage, read> brains: array<f32>;
@group(0) @binding(5) var<storage, read_write> state: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> scores: array<f32>;
@group(0) @binding(7) var<storage, read_write> felt: array<vec2f>;       // what the champion feels, added up: a row for each sense, and one for the ticks

var<private> place: array<vec2f, MOST_POINTS>;
var<private> speed: array<vec2f, MOST_POINTS>;
var<private> change: array<vec2f, MOST_POINTS>;
var<private> input: array<f32, MOST_INPUTS>;
var<private> hidden: array<f32, HIDDEN>;
var<private> signal: array<f32, MOST_SPRINGS>;    // what the brain asks of each muscle
var<private> pulled: array<f32, MOST_SPRINGS>;    // how far each muscle has got

// Where a place is along the floor: the cell, and how far into it.
struct Spot { cell: u32, into: f32 }
fn spot_of(x: f32) -> Spot {
  let along = (x - FLOOR_START) * CELLS_A_UNIT;
  let cell = clamp(floor(along), 0f, LAST_CELL);
  return Spot(u32(cell), along - cell);
}
fn slide_of(cell: u32) -> f32 { return ground[FLOOR_CELLS + (cell >> 2u)][cell & 3u]; }

fn think(at: u32, step: u32) {
  var centre = vec2f(0f);
  for (var p = 0u; p < shape.points; p++) { centre = centre + place[p]; }
  centre = centre / f32(shape.points);
  let beat = body.beat[(step / TICK) % BEAT];
  for (var k = 0u; k < METRONOME; k++) { input[k] = beat[k]; }
  for (var p = 0u; p < shape.points; p++) {
    let k = METRONOME + p * 4u;
    let offset = (place[p] - centre) / shape.long;
    let motion = speed[p] * FEEL;
    input[k] = offset.x; input[k + 1u] = offset.y; input[k + 2u] = motion.x; input[k + 3u] = motion.y;
  }
  // Every sense goes on the brain's own scale. Only the first creature adds up what it feels, and it is the champion.
  let senses = shape.inputs - METRONOME;
  let middles = at + shape.weights;
  for (var k = 0u; k < senses; k++) {
    let off = input[METRONOME + k] - brains[middles + k];
    if (at == 0u) { felt[k] = felt[k] + vec2f(off, off * off); }
    input[METRONOME + k] = off * brains[middles + senses + k];
  }
  if (at == 0u) { felt[senses].x = felt[senses].x + 1f; }
  if (shape.layered == 1u) {
    let bias = at + HIDDEN * shape.inputs;
    for (var h = 0u; h < HIDDEN; h++) {
      var sum = brains[bias + h];
      let row = at + h * shape.inputs;
      for (var k = 0u; k < shape.inputs; k++) { sum = sum + brains[row + k] * input[k]; }
      hidden[h] = squash(sum);
    }
    let second = bias + HIDDEN;
    let last = second + shape.muscles * HIDDEN;
    for (var m = 0u; m < shape.muscles; m++) {
      var sum = brains[last + m];
      let row = second + m * HIDDEN;
      for (var h = 0u; h < HIDDEN; h++) { sum = sum + brains[row + h] * hidden[h]; }
      signal[m] = squash(sum);
    }
  } else {
    let bias = at + shape.muscles * shape.inputs;
    for (var m = 0u; m < shape.muscles; m++) {
      var sum = brains[bias + m];
      let row = at + m * shape.inputs;
      for (var k = 0u; k < shape.inputs; k++) { sum = sum + brains[row + k] * input[k]; }
      signal[m] = squash(sum);
    }
  }
}

