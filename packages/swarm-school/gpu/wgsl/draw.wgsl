// Draws the replay straight from the buffer that it was worked out in. Nothing is read back.
struct View {
  // Clip space is (place - middle) * scale, and a line is `thick` pixels wide on a canvas of `size` pixels.
  middle: vec2f, scale: vec2f,
  size: vec2f,
  shift: vec2f,                                               // from where the swarm started to where it is drawn
  crowd: vec4f, floor: vec4f, edge: vec4f, ice: vec4f,        // colours, already multiplied by their alpha
  creatures: u32,                                             // how many are drawn
  thick: f32,
  line: f32,                                                  // the floor's edge, in pixels
  pale: f32,                                                  // how much of a creature is left once its run is over
  left: f32, long: f32, climb: f32,                           // where a stretch of the floor begins, how long it is, and how much higher the next one lies
}
@group(0) @binding(0) var<uniform> shape: Shape;
@group(0) @binding(1) var<uniform> body: Body;
@group(0) @binding(2) var<uniform> view: View;
@group(0) @binding(3) var<storage, read> state: array<vec4f>;
@group(0) @binding(4) var<storage, read> stretch: array<vec4f>;    // each cell's height, its rise, and 1 if it slides

fn seen(place: vec2f) -> vec2f { return (place - view.middle) * view.scale; }

// Six corners to a spring, and every spring of every creature in one run: drawing them as thousands of tiny instances
// is slow on many devices. The last creature goes first.
struct Out { @builtin(position) at: vec4f, @location(0) @interpolate(flat) colour: vec4f }
@vertex fn spring(@builtin(vertex_index) vertex: u32) -> Out {
  let corner = vertex % 6u;
  let i = vertex / 6u;
  let creature = view.creatures - 1u - i / shape.springs;
  let ends = body.ends[i % shape.springs];
  let home = creature * shape.stride;
  let a = seen(state[home + ends.x].xy + view.shift) * view.size;
  let b = seen(state[home + ends.y].xy + view.shift) * view.size;
  let along = (b - a) / max(length(b - a), 1e-3);
  // Two triangles, corner by corner: which side of the line, and which end of it.
  let side = select(-1f, 1f, corner == 1u || corner == 2u || corner == 4u);
  let end = select(a - along * view.thick * 0.5, b + along * view.thick * 0.5, corner == 2u || corner >= 4u);
  let place = end + vec2f(-along.y, along.x) * side * view.thick;
  // A creature whose run is over is drawn paler. The mark is in the last four numbers of its state.
  return Out(vec4f(place / view.size, 0f, 1f), view.crowd * select(1f, view.pale, state[home + shape.stride - 1u].z > 0f));
}
@fragment fn paint(in: Out) -> @location(0) vec4f { return in.colour; }

// Six corners to a cell of the floor, filled from its surface to the bottom of the canvas. The stretch is laid three
// times: before the one that is walked on, there, and after it.
struct Floor { @builtin(position) at: vec4f, @location(0) @interpolate(flat) colour: vec4f, @location(1) under: f32 }
@vertex fn surface(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> Floor {
  let corner = vertex % 6u;
  let cell = vertex / 6u;
  let right = corner == 2u || corner >= 4u;
  let top = corner == 1u || corner == 2u || corner == 4u;
  let turn = f32(instance) - 1f;
  let height = stretch[cell].x + select(0f, stretch[cell].y, right) + turn * view.climb;
  let x = view.left + (f32(cell) + select(0f, 1f, right)) / CELLS_A_UNIT + turn * view.long;
  var place = seen(vec2f(x, height));
  var under = 0f;
  if (!top) { under = max(0f, place.y + 1f) * view.size.y * 0.5f; place.y = -1f; }
  return Floor(vec4f(place, 0f, 1f), select(view.floor, view.ice, stretch[cell].z > 0f), under);
}
@fragment fn lay(in: Floor) -> @location(0) vec4f { return select(in.colour, view.edge, in.under < view.line); }
