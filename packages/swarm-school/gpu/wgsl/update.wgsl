// Moves the middle brain: one thread for each of its numbers. Follows moveMiddle in core/learners.ts.
struct Change { method: u32, best: u32, unspread: f32, scale: f32, warm_mean: f32, warm_square: f32, rate: f32, spare: u32 }
@group(0) @binding(0) var<uniform> shape: Shape;
@group(0) @binding(1) var<uniform> change: Change;
@group(0) @binding(2) var<storage, read> brains: array<f32>;
@group(0) @binding(3) var<storage, read> weights: array<f32>;
@group(0) @binding(4) var<storage, read_write> middle: array<f32>;
@group(0) @binding(5) var<storage, read_write> memory: array<vec2f>;     // Adam's mean and square

@compute @workgroup_size(WORKGROUP) fn update(@builtin(global_invocation_id) id: vec3u) {
  let j = id.x;
  if (j >= shape.size) { return; }
  let old = middle[j];
  if (change.method == METHOD_RANDOM) {
    if (change.best != NO_BEST) { middle[j] = brains[change.best * shape.size + j]; }
    return;
  }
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
