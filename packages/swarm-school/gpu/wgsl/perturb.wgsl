// Writes the swarm's brains: one thread for each number of each brain. Follows perturbPair in core/learners.ts.
struct Noise { generation: u32, fresh: u32, spread: f32, spare: u32 }
@group(0) @binding(0) var<uniform> shape: Shape;
@group(0) @binding(1) var<uniform> noise: Noise;
@group(0) @binding(2) var<storage, read> middle: array<f32>;
@group(0) @binding(3) var<storage, read_write> brains: array<f32>;

// A row of threads for each creature, because one row for the whole swarm would pass the limit on a dispatch.
@compute @workgroup_size(WORKGROUP) fn perturb(@builtin(global_invocation_id) id: vec3u) {
  let j = id.x;
  let creature = id.y;
  if (j >= shape.size || creature >= shape.n) { return; }
  let pair = creature >> 1u;
  var value = middle[j];
  if (pair > 0u && j < shape.weights) {
    let nudge = noise.spread * noise_at(pair_key(shape.seed, noise.generation, pair), j);
    if (noise.fresh == 1u) { value = 0f; }
    if ((creature & 1u) == 0u) { value = value + nudge; } else { value = value - nudge; }
  }
  brains[creature * shape.size + j] = value;
}
