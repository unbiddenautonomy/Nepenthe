// Draws the replay straight from the buffer that it was worked out in. Nothing is read back.
struct View {
  // Clip space is (place - middle) * scale, and a line is `thick` pixels wide on a canvas of `size` pixels.
  middle: vec2f, scale: vec2f,
  size: vec2f, thick: f32, thick_star: f32,
  crowd: vec4f, muscle: vec4f, bone: vec4f,                   // colours, already multiplied by their alpha
  floor: vec4f, edge: vec4f, ice: vec4f,
  creatures: u32, star: u32,                                  // how many are drawn, and the one that is drawn in full
  line: f32,                                                  // the floor's edge, in pixels
  pale: f32,                                                  // how much of a creature is left once its run is over
}
@group(0) @binding(0) var<uniform> shape: Shape;
@group(0) @binding(1) var<uniform> body: Body;
@group(0) @binding(2) var<uniform> view: View;
@group(0) @binding(3) var<storage, read> state: array<vec4f>;
@group(0) @binding(4) var<storage, read> ground: array<vec4f>;

// `spot` runs from -1 to 1 across a joint and is 0 everywhere on a spring. `round` is the joint's radius in pixels.
struct Out { @builtin(position) at: vec4f, @location(0) @interpolate(flat) colour: vec4f, @location(1) spot: vec2f, @location(2) @interpolate(flat) round: f32 }
// A creature whose run is over is drawn paler. The mark is in the last four numbers of its state.
fn strength_of(creature: u32) -> f32 { return select(1f, view.pale, state[creature * shape.stride + shape.stride - 1u].z > 0f); }
fn seen(place: vec2f) -> vec2f { return (place - view.middle) * view.scale; }

// Six corners to a spring, and every spring of every creature in one run: drawing them as thousands of tiny instances
// is slow on many devices. The last creature goes first. The star changes places with the first, so that it lies on top.
@vertex fn spring(@builtin(vertex_index) vertex: u32) -> Out {
  let corner = vertex % 6u;
  let i = vertex / 6u;
  let place_in_line = view.creatures - 1u - i / shape.springs;
  let creature = select(select(place_in_line, 0u, place_in_line == view.star), view.star, place_in_line == 0u);
  let star = creature == view.star;
  let ends = body.ends[i % shape.springs];
  let home = creature * shape.stride;
  let a = seen(state[home + ends.x].xy) * view.size;
  let b = seen(state[home + ends.y].xy) * view.size;
  let along = (b - a) / max(length(b - a), 1e-3);
  // A muscle swells as it shortens.
  let muscle = ends.z != NO_MUSCLE;
  var wide = view.thick;
  if (star) {
    wide = view.thick_star * 0.5f;
    if (muscle) { wide = view.thick_star * (1f - 0.45f * state[home + shape.points + ends.z / 4u][ends.z % 4u]); }
  }
  // Two triangles, corner by corner: which side of the line, and which end of it.
  let side = select(-1f, 1f, corner == 1u || corner == 2u || corner == 4u);
  let end = select(a - along * wide * 0.5, b + along * wide * 0.5, corner == 2u || corner >= 4u);
  let place = end + vec2f(-along.y, along.x) * side * wide;
  return Out(vec4f(place / view.size, 0f, 1f), select(view.crowd, select(view.bone, view.muscle, muscle), star) * strength_of(creature), vec2f(0f), 1f);
}

// Six corners to each of the star's joints.
@vertex fn joint(@builtin(vertex_index) vertex: u32) -> Out {
  let corner = vertex % 6u;
  let spot = vec2f(select(-1f, 1f, corner == 2u || corner >= 4u), select(-1f, 1f, corner == 1u || corner == 2u || corner == 4u));
  let round = view.thick_star * 0.8f + 0.5f;
  // Clip space is two units across, so a pixel is two of its parts.
  let place = seen(state[view.star * shape.stride + vertex / 6u].xy) + spot * round * 2f / view.size;
  return Out(vec4f(place, 0f, 1f), view.bone * strength_of(view.star), spot, round);
}
@fragment fn paint(in: Out) -> @location(0) vec4f { return in.colour * clamp((1f - length(in.spot)) * in.round, 0f, 1f); }

// Six corners to a cell of the floor, filled from its surface to the bottom of the canvas. The first and the last reach the edges.
struct Floor { @builtin(position) at: vec4f, @location(0) @interpolate(flat) colour: vec4f, @location(1) under: f32 }
@vertex fn surface(@builtin(vertex_index) vertex: u32) -> Floor {
  let corner = vertex % 6u;
  let cell = vertex / 6u;
  let right = corner == 2u || corner >= 4u;
  let top = corner == 1u || corner == 2u || corner == 4u;
  let height = ground[cell].x + select(0f, ground[cell].y, right);
  let x = FLOOR_START + (f32(cell) + select(0f, 1f, right)) / CELLS_A_UNIT;
  var place = seen(vec2f(x, height));
  var under = 0f;
  if (!top) { under = max(0f, place.y + 1f) * view.size.y * 0.5f; place.y = -1f; }
  if (cell == 0u && !right) { place.x = min(place.x, -1f); }
  if (cell == FLOOR_CELLS - 1u && right) { place.x = max(place.x, 1f); }
  let slides = ground[FLOOR_CELLS + (cell >> 2u)][cell & 3u] > 0.5f;
  return Floor(vec4f(place, 0f, 1f), select(view.floor, view.ice, slides), under);
}
@fragment fn lay(in: Floor) -> @location(0) vec4f { return select(in.colour, view.edge, in.under < view.line); }
