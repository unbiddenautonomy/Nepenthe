// Moves the middle brain: one thread for each of its numbers. Follows moveMiddle in core/learners.ts.
struct Change { method: u32, best: u32, unspread: f32, scale: f32, warm_mean: f32, warm_square: f32, rate: f32, newest: f32 }
@group(0) @binding(0) var<uniform> shape: Shape;
@group(0) @binding(1) var<uniform> change: Change;
@group(0) @binding(2) var<storage, read> brains: array<f32>;
@group(0) @binding(3) var<storage, read> weights: array<f32>;
@group(0) @binding(4) var<storage, read_write> middle: array<f32>;
@group(0) @binding(5) var<storage, read_write> memory: array<vec2f>;     // Adam's mean and square
@group(0) @binding(6) var<storage, read> felt: array<vec2f>;             // what the champion felt, as creature.wgsl adds it up

@compute @workgroup_size(WORKGROUP) fn update(@builtin(global_invocation_id) id: vec3u) {
  let j = id.x;
  if (j >= shape.size) { return; }
  let old = middle[j];
  if (change.method == METHOD_RANDOM) {
    if (change.best != NO_BEST) { middle[j] = brains[change.best * shape.size + j]; }
    return;
  }
  if (j >= shape.weights) { rescale(j); return; }
  // The noise is read back out of the brains and not made again, so it cannot disagree with what was perturbed.
  var sum = 0f;
  for (var pair = 0u; pair < shape.n / 2u; pair++) {
    sum = sum + weights[pair] * ((brains[2u * pair * shape.size + j] - old) * change.unspread);
  }
  if (change.method == METHOD_ARS) { middle[j] = old + ARS_RATE * sum; return; }
  let slope = sum * change.scale;
  let mean = KEEP_MEAN * memory[j].x + ADD_MEAN * slope;
  let square = KEEP_SQUARE * memory[j].y + ADD_SQUARE * (slope * slope);
  memory[j] = vec2f(mean, square);
  middle[j] = old + (change.rate * (mean * change.warm_mean)) / (sqrt(square * change.warm_square) + TINY);
}

// Moves the scale of one sense toward what the champion felt. Follows rescale in core/learners.ts. A sense has two
// numbers, and the thread of the first one writes both. The last ones may come on a scale of their own, and keep it.
fn rescale(j: u32) {
  let senses = shape.inputs - METRONOME;
  let k = j - shape.weights;
  let ticks = felt[senses].x;
  if (k >= senses - shape.own || ticks == 0f) { return; }
  let per = middle[j + senses];
  let moved = change.newest * (felt[k].x / ticks);
  let square = (1f - change.newest) * (1f / (per * per)) + change.newest * (felt[k].y / ticks);
  middle[j] = middle[j] + moved;
  middle[j + senses] = 1f / sqrt(max(square - moved * moved, LEAST_SPREAD));
}
