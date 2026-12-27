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
    let felt = speed[p] * FEEL;
    input[k] = offset.x; input[k + 1u] = offset.y; input[k + 2u] = felt.x; input[k + 3u] = felt.y;
  }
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

@compute @workgroup_size(WORKGROUP) fn simulate(@builtin(global_invocation_id) id: vec3u) {
  let creature = id.x;
  if (creature >= shape.n) { return; }
  let home = creature * shape.stride;
  let slack = home + shape.points;
  for (var p = 0u; p < shape.points; p++) { let four = state[home + p]; place[p] = four.xy; speed[p] = four.zw; }
  for (var m = 0u; m < shape.muscles; m++) { pulled[m] = state[slack + (m >> 2u)][m & 3u]; }

  for (var i = 0u; i < call.steps; i++) {
    let step = call.first + i;
    if (step % TICK == 0u) { think(creature * shape.size, step); }
    for (var m = 0u; m < shape.muscles; m++) { pulled[m] = pulled[m] + ANSWER * (signal[m] - pulled[m]); }
    for (var p = 0u; p < shape.points; p++) { change[p] = vec2f(0f); }
    for (var s = 0u; s < shape.springs; s++) {
      let ends = body.ends[s];
      var target_length = body.pull[s].x;
      if (ends.z != NO_MUSCLE) { target_length = target_length + body.pull[s].y * pulled[ends.z]; }
      let apart = place[ends.x] - place[ends.y];
      let long = sqrt(apart.x * apart.x + apart.y * apart.y) + SOFTENING;
      let push = (PUSH * (long - target_length)) / long * apart;
      change[ends.x] = change[ends.x] - push;
      change[ends.y] = change[ends.y] + push;
    }
    for (var p = 0u; p < shape.points; p++) {
      var v = DRAG * speed[p] + change[p];
      v.y = v.y - FALL;
      v = clamp(v, vec2f(-TOP_SPEED), vec2f(TOP_SPEED));
      // Contact is tested where the point would land, so that a pressed foot is held still and does not creep.
      var next = place[p] + DT * v;
      var spot = spot_of(next.x);
      var cell = ground[spot.cell];
      if (next.y < cell.x + cell.y * spot.into) {
        let into = v.x * cell.z + v.y * cell.w;
        if (into < 0f) {
          let along = (v.x * cell.w - v.y * cell.z) * slide_of(spot.cell);
          v = vec2f(along * cell.w, -along * cell.z);
          next = place[p] + DT * v;
          spot = spot_of(next.x);
          cell = ground[spot.cell];
        }
        // Still under the ground after the move: out along the cell's normal to the surface.
        let under = (cell.x + cell.y * spot.into) - next.y;
        if (under > 0f) { next = next + (under * cell.w) * cell.zw; }
      }
      place[p] = next;
      speed[p] = v;
    }
  }

  var sum = 0f;
  for (var p = 0u; p < shape.points; p++) { state[home + p] = vec4f(place[p], speed[p]); sum = sum + place[p].x; }
  for (var m = 0u; m < shape.muscles; m = m + 4u) { state[slack + (m >> 2u)] = vec4f(pulled[m], pulled[m + 1u], pulled[m + 2u], pulled[m + 3u]); }
  scores[creature] = (sum / f32(shape.points) - shape.start_x) / shape.long;
}
