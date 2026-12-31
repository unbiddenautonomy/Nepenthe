// Puts every creature at the start of its pair, as setOut() in core/start.ts wrote it. Two creatures are a pair.
@group(0) @binding(0) var<uniform> shape: Shape;
@group(0) @binding(1) var<storage, read> starts: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> state: array<vec4f>;

@compute @workgroup_size(WORKGROUP) fn reset(@builtin(global_invocation_id) id: vec3u) {
  let creature = id.x;
  if (creature >= shape.n) { return; }
  let mine = ((creature >> 1u) % STARTS) * shape.stride;
  for (var i = 0u; i < shape.stride; i++) { state[creature * shape.stride + i] = starts[mine + i]; }
}
