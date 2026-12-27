// Puts every creature at rest on the start pad, with its muscles slack. Follows rest() in core/sim.ts.
@group(0) @binding(0) var<uniform> shape: Shape;
@group(0) @binding(1) var<uniform> body: Body;
@group(0) @binding(2) var<storage, read_write> state: array<vec4f>;

@compute @workgroup_size(WORKGROUP) fn reset(@builtin(global_invocation_id) id: vec3u) {
  let creature = id.x;
  if (creature >= shape.n) { return; }
  let home = creature * shape.stride;
  for (var i = 0u; i < shape.stride; i++) {
    var four = vec4f(0f);
    if (i < shape.points) { four = vec4f(body.rest[i].xy, 0f, 0f); }
    state[home + i] = four;
  }
}
